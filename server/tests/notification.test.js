import 'dotenv/config';
import request from 'supertest';
import app from '../src/app.js';
import { db } from '../src/config/db.js';
import { cleanDatabase } from './setup.js';


describe('Draft Privacy & Student In-App Notifications', () => {
    let enrolledStudentToken;
    let otherStudentToken;
    let instructorToken;
    let courseId;
    let moduleId;
    let lesson2Id;
    let notificationId;

    beforeAll(async () => {
        await cleanDatabase();

        const s1 = await request(app).post('/api/v1/auth/register').send({
            name: 'Enrolled Student',
            email: 'notif_student@example.com',
            password: 'password123',
            role: 'STUDENT',
        });
        const s2 = await request(app).post('/api/v1/auth/register').send({
            name: 'Unenrolled Student',
            email: 'notif_other_student@example.com',
            password: 'password123',
            role: 'STUDENT',
        });
        const inst = await request(app).post('/api/v1/auth/register').send({
            name: 'Course Instructor',
            email: 'notif_instructor@example.com',
            password: 'password123',
            role: 'INSTRUCTOR',
        });

        enrolledStudentToken = s1.body.data.token;
        otherStudentToken = s2.body.data.token;
        instructorToken = inst.body.data.token;

        // Create draft course + 1 module + 1 lesson
        const courseRes = await request(app)
            .post('/api/v1/courses')
            .set('Authorization', `Bearer ${instructorToken}`)
            .send({
                title: 'Notification Lifecycle Course',
                description: 'Testing draft privacy and live update notifications.',
                price: 0,
            });
        courseId = courseRes.body.data.course.id;

        const modRes = await request(app)
            .post(`/api/v1/courses/${courseId}/modules`)
            .set('Authorization', `Bearer ${instructorToken}`)
            .send({ title: 'Module 1', orderIndex: 1 });
        moduleId = modRes.body.data.module.id;

        await request(app)
            .post(`/api/v1/modules/${moduleId}/lessons`)
            .set('Authorization', `Bearer ${instructorToken}`)
            .send({ title: 'Lesson 1', orderIndex: 1 });

        const lesson2Res = await request(app)
            .post(`/api/v1/modules/${moduleId}/lessons`)
            .set('Authorization', `Bearer ${instructorToken}`)
            .send({ title: 'Lesson 2: Original', orderIndex: 2 });
        lesson2Id = lesson2Res.body.data.lesson.id;
    }, 60000);

    afterAll(async () => {
        await cleanDatabase();
        await db.$disconnect();
    }, 30000);

    describe('Draft Course Privacy Lock (GET /api/v1/courses/:id)', () => {
        it('should block guests and students from viewing an unpublished draft (404 Not Found)', async () => {
            const guestRes = await request(app).get(`/api/v1/courses/${courseId}`);
            expect(guestRes.status).toBe(404);

            const studentRes = await request(app)
                .get(`/api/v1/courses/${courseId}`)
                .set('Authorization', `Bearer ${enrolledStudentToken}`);
            expect(studentRes.status).toBe(404);
        });

        it('should allow the owning instructor to view their own draft (200 OK)', async () => {
            const instRes = await request(app)
                .get(`/api/v1/courses/${courseId}`)
                .set('Authorization', `Bearer ${instructorToken}`);

            expect(instRes.status).toBe(200);
            expect(instRes.body.data.course.isPublished).toBe(false);
        });
    });

    describe('Published Course Updates & Notification Delivery', () => {
        it('should publish the course, enroll one student, and notify only that student on updates', async () => {
            // Publish & enroll student 1 (student 2 stays unenrolled)
            await request(app)
                .patch(`/api/v1/courses/${courseId}/publish`)
                .set('Authorization', `Bearer ${instructorToken}`);

            await request(app)
                .post(`/api/v1/courses/${courseId}/enroll`)
                .set('Authorization', `Bearer ${enrolledStudentToken}`);

            // Update published course title -> triggers notification
            const updateRes = await request(app)
                .put(`/api/v1/courses/${courseId}`)
                .set('Authorization', `Bearer ${instructorToken}`)
                .send({ title: 'Notification Lifecycle Course v2' });
            expect(updateRes.status).toBe(200);

            // Edit an existing lesson on the published course -> triggers notification
            const lessonEditRes = await request(app)
                .put(`/api/v1/lessons/${lesson2Id}`)
                .set('Authorization', `Bearer ${instructorToken}`)
                .send({ title: 'Lesson 2: Updated Content', content: 'Updated notes.' });
            expect(lessonEditRes.status).toBe(200);
            expect(lessonEditRes.body.data.lesson.title).toBe('Lesson 2: Updated Content');

            // Enrolled student should have 2 unread notifications
            const notifRes = await request(app)
                .get('/api/v1/notifications')
                .set('Authorization', `Bearer ${enrolledStudentToken}`);

            expect(notifRes.status).toBe(200);
            expect(notifRes.body.data.unreadCount).toBe(2);
            expect(notifRes.body.data.notifications).toHaveLength(2);
            notificationId = notifRes.body.data.notifications[0].id;

            // Unenrolled student should have 0 notifications
            const otherNotifRes = await request(app)
                .get('/api/v1/notifications')
                .set('Authorization', `Bearer ${otherStudentToken}`);
            expect(otherNotifRes.body.data.unreadCount).toBe(0);
        });

        it('should reject another user marking a notification as read (403 Forbidden)', async () => {
            const res = await request(app)
                .patch(`/api/v1/notifications/${notificationId}/read`)
                .set('Authorization', `Bearer ${otherStudentToken}`);

            expect(res.status).toBe(403);
        });

        it('should mark single notification and all notifications as read for owner (200 OK)', async () => {
            const readOne = await request(app)
                .patch(`/api/v1/notifications/${notificationId}/read`)
                .set('Authorization', `Bearer ${enrolledStudentToken}`);
            expect(readOne.status).toBe(200);
            expect(readOne.body.data.notification.isRead).toBe(true);

            const readAll = await request(app)
                .patch('/api/v1/notifications/read-all')
                .set('Authorization', `Bearer ${enrolledStudentToken}`);
            expect(readAll.status).toBe(200);

            const checkUnread = await request(app)
                .get('/api/v1/notifications')
                .set('Authorization', `Bearer ${enrolledStudentToken}`);
            expect(checkUnread.body.data.unreadCount).toBe(0);
        });

        it('should block adding new modules or lessons once a student has enrolled (400 Bad Request)', async () => {
            const modRes = await request(app)
                .post(`/api/v1/courses/${courseId}/modules`)
                .set('Authorization', `Bearer ${instructorToken}`)
                .send({ title: 'Module 2 Blocked', orderIndex: 2 });
            expect(modRes.status).toBe(400);
            expect(modRes.body.message).toMatch(/after students have enrolled/i);

            const lessonRes = await request(app)
                .post(`/api/v1/modules/${moduleId}/lessons`)
                .set('Authorization', `Bearer ${instructorToken}`)
                .send({ title: 'Lesson 3 Blocked', orderIndex: 3 });
            expect(lessonRes.status).toBe(400);
            expect(lessonRes.body.message).toMatch(/after students have enrolled/i);
        });
    });

    describe('Unpublishing Course Rules (Notifications, Retained Access & Certificate Suppression)', () => {
        it('should unpublish the course, notify enrolled student, retain access, and withhold certificate on completion', async () => {
            // Unpublish course
            const unpublishRes = await request(app)
                .patch(`/api/v1/courses/${courseId}/publish`)
                .set('Authorization', `Bearer ${instructorToken}`);
            expect(unpublishRes.status).toBe(200);
            expect(unpublishRes.body.data.course.isPublished).toBe(false);

            // Enrolled student received the "Course Unpublished" notification
            const notifRes = await request(app)
                .get('/api/v1/notifications')
                .set('Authorization', `Bearer ${enrolledStudentToken}`);
            const unpublishNotif = notifRes.body.data.notifications.find(
                (n) => n.title === 'Course Unpublished'
            );
            expect(unpublishNotif).toBeDefined();

            // Unenrolled student is blocked (404), but enrolled student retains access (200)
            const unenrolledGet = await request(app)
                .get(`/api/v1/courses/${courseId}`)
                .set('Authorization', `Bearer ${otherStudentToken}`);
            expect(unenrolledGet.status).toBe(404);

            const enrolledGet = await request(app)
                .get(`/api/v1/courses/${courseId}`)
                .set('Authorization', `Bearer ${enrolledStudentToken}`);
            expect(enrolledGet.status).toBe(200);

            // Enrolled student completes all lessons -> 100% progress, but certificate is null
            const lessons = enrolledGet.body.data.course.modules[0].lessons;
            await request(app)
                .post(`/api/v1/lessons/${lessons[0].id}/complete`)
                .set('Authorization', `Bearer ${enrolledStudentToken}`);

            const finalRes = await request(app)
                .post(`/api/v1/lessons/${lessons[1].id}/complete`)
                .set('Authorization', `Bearer ${enrolledStudentToken}`);

            expect(finalRes.status).toBe(200);
            expect(finalRes.body.data.courseCompleted).toBe(true);
            expect(finalRes.body.data.progressPercentage).toBe(100);
            expect(finalRes.body.data.certificate).toBeNull();
        });
    });
});