import 'dotenv/config';
import request from 'supertest';
import app from '../src/app.js';
import { db } from '../src/config/db.js';
import { cleanDatabase } from './setup.js';


describe('Curriculum Edit, Delete, Reorder & Course Deletion Tests', () => {
	let instructorToken;
	let otherInstructorToken;
	let studentToken;
	let studentId;
	let courseId;
	let mod1Id;
	let mod2Id;
	let l1Id;
	let l2Id;

	beforeAll(async () => {
		await cleanDatabase();

		const inst = await request(app).post('/api/v1/auth/register').send({
			name: 'Curr Instructor',
			email: 'curr_instructor@example.com',
			password: 'password123',
			role: 'INSTRUCTOR',
		});
		const otherInst = await request(app).post('/api/v1/auth/register').send({
			name: 'Other Instructor',
			email: 'curr_other_instructor@example.com',
			password: 'password123',
			role: 'INSTRUCTOR',
		});
		const student = await request(app).post('/api/v1/auth/register').send({
			name: 'Curr Student',
			email: 'curr_student@example.com',
			password: 'password123',
			role: 'STUDENT',
		});

		instructorToken = inst.body.data.token;
		otherInstructorToken = otherInst.body.data.token;
		studentToken = student.body.data.token;
		studentId = student.body.data.user.id;

		const cRes = await request(app)
			.post('/api/v1/courses')
			.set('Authorization', `Bearer ${instructorToken}`)
			.send({
				title: 'Curriculum CRUD Course',
				description: 'Testing module and lesson editing, deletion, and reordering.',
				price: 0,
			});
		courseId = cRes.body.data.course.id;

		const m1 = await request(app)
			.post(`/api/v1/courses/${courseId}/modules`)
			.set('Authorization', `Bearer ${instructorToken}`)
			.send({ title: 'Module One', orderIndex: 1 });
		const m2 = await request(app)
			.post(`/api/v1/courses/${courseId}/modules`)
			.set('Authorization', `Bearer ${instructorToken}`)
			.send({ title: 'Module Two', orderIndex: 2 });
		mod1Id = m1.body.data.module.id;
		mod2Id = m2.body.data.module.id;

		const l1 = await request(app)
			.post(`/api/v1/modules/${mod1Id}/lessons`)
			.set('Authorization', `Bearer ${instructorToken}`)
			.send({ title: 'Lesson One', orderIndex: 1 });
		const l2 = await request(app)
			.post(`/api/v1/modules/${mod1Id}/lessons`)
			.set('Authorization', `Bearer ${instructorToken}`)
			.send({ title: 'Lesson Two', orderIndex: 2 });
		l1Id = l1.body.data.lesson.id;
		l2Id = l2.body.data.lesson.id;
	}, 30000);

	afterAll(async () => {
		await cleanDatabase();
		await db.$disconnect();
	}, 30000);

	describe('While 0 Students Are Enrolled', () => {
		it('should reject another instructor editing a module (403 Forbidden)', async () => {
			const res = await request(app)
				.put(`/api/v1/modules/${mod1Id}`)
				.set('Authorization', `Bearer ${otherInstructorToken}`)
				.send({ title: 'Hijacked Title' });
			expect(res.status).toBe(403);
		});

		it('should allow owner to rename a module (200 OK)', async () => {
			const res = await request(app)
				.put(`/api/v1/modules/${mod1Id}`)
				.set('Authorization', `Bearer ${instructorToken}`)
				.send({ title: 'Module One Renamed' });
			expect(res.status).toBe(200);
			expect(res.body.data.module.title).toBe('Module One Renamed');
		});

		it('should reject invalid/incomplete orderedIds on reorder (422)', async () => {
			const res = await request(app)
				.patch(`/api/v1/courses/${courseId}/modules/reorder`)
				.set('Authorization', `Bearer ${instructorToken}`)
				.send({ orderedIds: [mod1Id] }); // Missing mod2Id
			expect(res.status).toBe(422);

			const dupRes = await request(app)
				.patch(`/api/v1/courses/${courseId}/modules/reorder`)
				.set('Authorization', `Bearer ${instructorToken}`)
				.send({ orderedIds: [mod1Id, mod1Id] });
			expect(dupRes.status).toBe(422);
		});

		it('should reorder modules and lessons cleanly (200 OK)', async () => {
			const modReorder = await request(app)
				.patch(`/api/v1/courses/${courseId}/modules/reorder`)
				.set('Authorization', `Bearer ${instructorToken}`)
				.send({ orderedIds: [mod2Id, mod1Id] });
			expect(modReorder.status).toBe(200);
			expect(modReorder.body.data.modules[0]).toMatchObject({ id: mod2Id, orderIndex: 1 });
			expect(modReorder.body.data.modules[1]).toMatchObject({ id: mod1Id, orderIndex: 2 });

			const lessonReorder = await request(app)
				.patch(`/api/v1/modules/${mod1Id}/lessons/reorder`)
				.set('Authorization', `Bearer ${instructorToken}`)
				.send({ orderedIds: [l2Id, l1Id] });
			expect(lessonReorder.status).toBe(200);
			expect(lessonReorder.body.data.lessons[0]).toMatchObject({ id: l2Id, orderIndex: 1 });
		});

		it('should delete a module/lesson and compact remaining orderIndex values (200 OK)', async () => {
			const delMod = await request(app)
				.delete(`/api/v1/modules/${mod2Id}`)
				.set('Authorization', `Bearer ${instructorToken}`);
			expect(delMod.status).toBe(200);

			const remainingMod = await db.module.findUnique({ where: { id: mod1Id } });
			expect(remainingMod.orderIndex).toBe(1);

			const delLesson = await request(app)
				.delete(`/api/v1/lessons/${l2Id}`)
				.set('Authorization', `Bearer ${instructorToken}`);
			expect(delLesson.status).toBe(200);

			const remainingLesson = await db.lesson.findUnique({ where: { id: l1Id } });
			expect(remainingLesson.orderIndex).toBe(1);
		});

		it('should block deleting the last module or lesson of a published 0-enrollment course (400)', async () => {
			await request(app)
				.patch(`/api/v1/courses/${courseId}/publish`)
				.set('Authorization', `Bearer ${instructorToken}`);

			const delLastMod = await request(app)
				.delete(`/api/v1/modules/${mod1Id}`)
				.set('Authorization', `Bearer ${instructorToken}`);
			expect(delLastMod.status).toBe(400);
			expect(delLastMod.body.message).toMatch(/unpublish the course first/i);

			const delLastLesson = await request(app)
				.delete(`/api/v1/lessons/${l1Id}`)
				.set('Authorization', `Bearer ${instructorToken}`);
			expect(delLastLesson.status).toBe(400);
			expect(delLastLesson.body.message).toMatch(/unpublish the course first/i);
		});

		it('should reject creating duplicate orderIndex for modules and lessons (409 Conflict)', async () => {
			const dupMod = await request(app)
				.post(`/api/v1/courses/${courseId}/modules`)
				.set('Authorization', `Bearer ${instructorToken}`)
				.send({ title: 'Duplicate Order Mod', orderIndex: 1 });
			expect(dupMod.status).toBe(409);

			const dupLesson = await request(app)
				.post(`/api/v1/modules/${mod1Id}/lessons`)
				.set('Authorization', `Bearer ${instructorToken}`)
				.send({ title: 'Duplicate Order Lesson', orderIndex: 1 });
			expect(dupLesson.status).toBe(409);
		});
	});

	describe('Once Students Enroll (Structural Lock) & Course Deletion Rules', () => {
		it('should lock delete/reorder, allow module rename + notify, and block deleting enrolled course', async () => {
			await request(app)
				.post(`/api/v1/courses/${courseId}/enroll`)
				.set('Authorization', `Bearer ${studentToken}`);

			const delLesson = await request(app)
				.delete(`/api/v1/lessons/${l1Id}`)
				.set('Authorization', `Bearer ${instructorToken}`);
			expect(delLesson.status).toBe(400);

			const delMod = await request(app)
				.delete(`/api/v1/modules/${mod1Id}`)
				.set('Authorization', `Bearer ${instructorToken}`);
			expect(delMod.status).toBe(400);

			const reorderMod = await request(app)
				.patch(`/api/v1/courses/${courseId}/modules/reorder`)
				.set('Authorization', `Bearer ${instructorToken}`)
				.send({ orderedIds: [mod1Id] });
			expect(reorderMod.status).toBe(400);

			const reorderLesson = await request(app)
				.patch(`/api/v1/modules/${mod1Id}/lessons/reorder`)
				.set('Authorization', `Bearer ${instructorToken}`)
				.send({ orderedIds: [l1Id] });
			expect(reorderLesson.status).toBe(400);

			// Module rename is still allowed and notifies enrolled students
			const renameMod = await request(app)
				.put(`/api/v1/modules/${mod1Id}`)
				.set('Authorization', `Bearer ${instructorToken}`)
				.send({ title: 'Module One Updated Live' });
			expect(renameMod.status).toBe(200);

			const notifs = await request(app)
				.get('/api/v1/notifications')
				.set('Authorization', `Bearer ${studentToken}`);
			expect(notifs.body.data.notifications[0].title).toBe('Module Updated');

			// Cannot delete a course with enrolled students
			const delCourse = await request(app)
				.delete(`/api/v1/courses/${courseId}`)
				.set('Authorization', `Bearer ${instructorToken}`);
			expect(delCourse.status).toBe(400);
		});

		it('should block deleting a course with a PENDING payment, and allow deleting a clean draft', async () => {
			// Course with PENDING payment (0 enrollments)
			const pendingCourseRes = await request(app)
				.post('/api/v1/courses')
				.set('Authorization', `Bearer ${instructorToken}`)
				.send({
					title: 'Pending Payment Draft',
					description: 'Has a pending payment record attached to block deletion.',
					price: 1000,
				});
			const pendingCourseId = pendingCourseRes.body.data.course.id;

			await db.payment.create({
				data: {
					reference: `ROOK_DEL_BLOCK_${Date.now()}`,
					amount: 1000,
					currency: 'NGN',
					status: 'PENDING',
					studentId,
					courseId: pendingCourseId,
				},
			});

			const blockedDel = await request(app)
				.delete(`/api/v1/courses/${pendingCourseId}`)
				.set('Authorization', `Bearer ${instructorToken}`);
			expect(blockedDel.status).toBe(400);
			expect(blockedDel.body.message).toMatch(/payment records/i);

			// Clean draft (0 enrollments, 0 payments)
			const cleanDraftRes = await request(app)
				.post('/api/v1/courses')
				.set('Authorization', `Bearer ${instructorToken}`)
				.send({
					title: 'Disposable Draft Course',
					description: 'This draft has no enrollments or payments and should delete cleanly.',
					price: 0,
				});
			const cleanDraftId = cleanDraftRes.body.data.course.id;

			const allowedDel = await request(app)
				.delete(`/api/v1/courses/${cleanDraftId}`)
				.set('Authorization', `Bearer ${instructorToken}`);
			expect(allowedDel.status).toBe(200);

			const checkGone = await request(app)
				.get(`/api/v1/courses/${cleanDraftId}`)
				.set('Authorization', `Bearer ${instructorToken}`);
			expect(checkGone.status).toBe(404);
		});
	});
});