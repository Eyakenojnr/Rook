import 'dotenv/config';
import request from 'supertest';
import app from '../src/app.js';
import { db } from '../src/config/db.js';
import { cleanDatabase } from './setup.js';


describe('Atomic Full Course Save (PUT /api/v1/courses/:id/full) & Student Stats', () => {
    let instructorToken;
    let otherInstructorToken;
    let student1Token;
    let student2Token;
    let courseId;
    let otherCourseModId;
    let mod1Id;
    let lesson1Id;

    beforeAll(async () => {
        await cleanDatabase();

        const inst = await request(app).post('/api/v1/auth/register').send({
            name: 'Full Instructor',
            email: 'full_instructor@example.com',
            password: 'password123',
            role: 'INSTRUCTOR',
        });
        const otherInst = await request(app).post('/api/v1/auth/register').send({
            name: 'Full Other',
            email: 'full_other_instructor@example.com',
            password: 'password123',
            role: 'INSTRUCTOR',
        });
        const s1 = await request(app).post('/api/v1/auth/register').send({
            name: 'Full Student One',
            email: 'full_student1@example.com',
            password: 'password123',
            role: 'STUDENT',
        });
        const s2 = await request(app).post('/api/v1/auth/register').send({
            name: 'Full Student Two',
            email: 'full_student2@example.com',
            password: 'password123',
            role: 'STUDENT',
        });

        instructorToken = inst.body.data.token;
        otherInstructorToken = otherInst.body.data.token;
        student1Token = s1.body.data.token;
        student2Token = s2.body.data.token;

        // Create main draft course
        const cRes = await request(app)
            .post('/api/v1/courses')
            .set('Authorization', `Bearer ${instructorToken}`)
            .send({
                title: 'Original Course Title',
                description: 'Original description with enough length for validation.',
                price: 1000,
            });
        courseId = cRes.body.data.course.id;

        const mRes = await request(app)
            .post(`/api/v1/courses/${courseId}/modules`)
            .set('Authorization', `Bearer ${instructorToken}`)
            .send({ title: 'Module 1', orderIndex: 1 });
        mod1Id = mRes.body.data.module.id;

        const lRes = await request(app)
            .post(`/api/v1/modules/${mod1Id}/lessons`)
            .set('Authorization', `Bearer ${instructorToken}`)
            .send({ title: 'Lesson 1', content: 'Initial notes', orderIndex: 1 });
        lesson1Id = lRes.body.data.lesson.id;

        // Create a second instructor's course/module for IDOR testing
        const otherCourse = await request(app)
            .post('/api/v1/courses')
            .set('Authorization', `Bearer ${otherInstructorToken}`)
            .send({
                title: 'Foreign Instructor Course',
                description: 'Belongs to another instructor for IDOR test.',
                price: 0,
            });
        const otherMod = await request(app)
            .post(`/api/v1/courses/${otherCourse.body.data.course.id}/modules`)
            .set('Authorization', `Bearer ${otherInstructorToken}`)
            .send({ title: 'Foreign Mod', orderIndex: 1 });
        otherCourseModId = otherMod.body.data.module.id;
    }, 30000);

    afterAll(async () => {
        await cleanDatabase();
        await db.$disconnect();
    }, 30000);

    it('should reject non-owner instructors (403 Forbidden)', async () => {
        const res = await request(app)
            .put(`/api/v1/courses/${courseId}/full`)
            .set('Authorization', `Bearer ${otherInstructorToken}`)
            .send({
                title: 'Hijacked Title',
                description: 'Hijacked description long enough to pass validation.',
                price: 0,
                modules: [],
            });
        expect(res.status).toBe(403);
    });

    it('should reject invalid nested lesson and leave course unchanged (atomic validation)', async () => {
        const res = await request(app)
            .put(`/api/v1/courses/${courseId}/full`)
            .set('Authorization', `Bearer ${instructorToken}`)
            .send({
                title: 'Should Not Save This Title',
                description: 'Updated description that should not persist at all.',
                price: 2000,
                modules: [
                    {
                        id: mod1Id,
                        title: 'Module 1 Updated',
                        lessons: [{ id: lesson1Id, title: 'X' }], // Too short -> 422
                    },
                ],
            });
        expect(res.status).toBe(422);

        const check = await db.course.findUnique({ where: { id: courseId } });
        expect(check.title).toBe('Original Course Title');
    });

    it('should reject foreign module IDs from another course (422 IDOR guard)', async () => {
        const res = await request(app)
            .put(`/api/v1/courses/${courseId}/full`)
            .set('Authorization', `Bearer ${instructorToken}`)
            .send({
                title: 'Original Course Title',
                description: 'Original description with enough length for validation.',
                price: 1000,
                modules: [{ id: otherCourseModId, title: 'Stolen Module', lessons: [] }],
            });
        expect(res.status).toBe(422);
    });

    it('should atomically save metadata, edit existing content, and add new module/lesson on 0-enrollment draft', async () => {
        const res = await request(app)
            .put(`/api/v1/courses/${courseId}/full`)
            .set('Authorization', `Bearer ${instructorToken}`)
            .send({
                title: 'Full Save Course v2',
                description: 'Updated description with enough length for validation.',
                price: 0,
                modules: [
                    {
                        id: mod1Id,
                        title: 'Module 1 Renamed',
                        lessons: [
                            { id: lesson1Id, title: 'Lesson 1 Renamed', content: 'Updated notes', videoUrl: '' },
                        ],
                    },
                    {
                        title: 'Module 2 Brand New',
                        lessons: [{ title: 'Lesson 2 Brand New', content: 'New module notes' }],
                    },
                ],
            });

        expect(res.status).toBe(200);
        const saved = res.body.data.course;
        expect(saved.title).toBe('Full Save Course v2');
        expect(saved.modules).toHaveLength(2);
        expect(saved.modules[0].title).toBe('Module 1 Renamed');
        expect(saved.modules[1].orderIndex).toBe(2);
        expect(saved.modules[1].lessons[0].title).toBe('Lesson 2 Brand New');
    });

    it('should compute accurate owner-only studentStats (total, inProgress, completed) and hide them from students', async () => {
        // Publish and enroll 2 students
        await request(app)
            .patch(`/api/v1/courses/${courseId}/publish`)
            .set('Authorization', `Bearer ${instructorToken}`);

        await request(app)
            .post(`/api/v1/courses/${courseId}/enroll`)
            .set('Authorization', `Bearer ${student1Token}`);
        await request(app)
            .post(`/api/v1/courses/${courseId}/enroll`)
            .set('Authorization', `Bearer ${student2Token}`);

        // Fetch syllabus to get both lesson IDs
        const ownerViewBefore = await request(app)
            .get(`/api/v1/courses/${courseId}`)
            .set('Authorization', `Bearer ${instructorToken}`);
        const m1l1 = ownerViewBefore.body.data.course.modules[0].lessons[0].id;
        const m2l1 = ownerViewBefore.body.data.course.modules[1].lessons[0].id;

        // Student 1 completes both lessons (100% -> Completed); Student 2 completes 0 (In Progress)
        await request(app)
            .post(`/api/v1/lessons/${m1l1}/complete`)
            .set('Authorization', `Bearer ${student1Token}`);
        await request(app)
            .post(`/api/v1/lessons/${m2l1}/complete`)
            .set('Authorization', `Bearer ${student1Token}`);

        // Owner sees accurate breakdown
        const ownerView = await request(app)
            .get(`/api/v1/courses/${courseId}`)
            .set('Authorization', `Bearer ${instructorToken}`);
        expect(ownerView.status).toBe(200);
        expect(ownerView.body.data.course.studentStats).toEqual({
            totalEnrolled: 2,
            inProgressCount: 1,
            completedCount: 1,
        });

        // Student must NOT receive studentStats or _count
        const studentView = await request(app)
            .get(`/api/v1/courses/${courseId}`)
            .set('Authorization', `Bearer ${student2Token}`);
        expect(studentView.body.data.course.studentStats).toBeUndefined();
        expect(studentView.body.data.course._count).toBeUndefined();
    });

    it('should enforce structural lock after enrollment and emit only ONE notification per full save', async () => {
        const current = await request(app)
            .get(`/api/v1/courses/${courseId}`)
            .set('Authorization', `Bearer ${instructorToken}`);
        const [m1, m2] = current.body.data.course.modules;

        // Attempt to reorder modules after enrollment -> must fail 400
        const blockedReorder = await request(app)
            .put(`/api/v1/courses/${courseId}/full`)
            .set('Authorization', `Bearer ${instructorToken}`)
            .send({
                title: 'Full Save Course v2',
                description: 'Updated description with enough length for validation.',
                price: 0,
                modules: [m2, m1], // Swapped order
            });
        expect(blockedReorder.status).toBe(400);

        // Valid content-only multi-edit (course title + module title + lesson content) -> 200 & ONLY 1 notification
        const validSave = await request(app)
            .put(`/api/v1/courses/${courseId}/full`)
            .set('Authorization', `Bearer ${instructorToken}`)
            .send({
                title: 'Full Save Course v3',
                description: 'Updated description with enough length for validation.',
                price: 0,
                modules: [
                    {
                        id: m1.id,
                        title: 'Module 1 Final Title',
                        lessons: [
                            { id: m1.lessons[0].id, title: 'Lesson 1 Final Title', content: 'Final notes' },
                        ],
                    },
                    {
                        id: m2.id,
                        title: 'Module 2 Final Title',
                        lessons: [
                            { id: m2.lessons[0].id, title: 'Lesson 2 Final Title', content: 'Final notes 2' },
                        ],
                    },
                ],
            });
        expect(validSave.status).toBe(200);

        const notifs = await request(app)
            .get('/api/v1/notifications')
            .set('Authorization', `Bearer ${student2Token}`);
        expect(notifs.body.data.unreadCount).toBe(1);
        expect(notifs.body.data.notifications[0].title).toBe('Course Updated');
    });
});