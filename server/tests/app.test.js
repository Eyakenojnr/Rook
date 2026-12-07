import 'dotenv/config';
import request from 'supertest';
import app from '../src/app.js';
import { db } from '../src/config/db.js';


describe('Global App & Error Middleware Tests', () => {
	afterAll(async () => {
		await db.$disconnect();
	});

	describe('GET /health', () => {
		it('should return 200 OK when the server is healthy', async () => {
			const response = await request(app).get('/health');

			expect(response.status).toBe(200);
			expect(response.body.status).toBe('success');
			expect(response.body.timestamp).toBeDefined();
		});
	});

	describe('404 Not Found Fallback', () => {
		it('should return 404 with status "fail" for an unknown GET route', async () => {
			const response = await request(app).get('/api/v1/nonexistent-route');

			expect(response.status).toBe(404);
			expect(response.body.status).toBe('fail');
			expect(response.body.message).toMatch(/route not found/i);
		});

		it('should return 404 for an unknown POST route', async () => {
			const response = await request(app)
				.post('/api/v1/payment/verify/fake_ref') // Catching singular vs plural typos
				.send({});

			expect(response.status).toBe(404);
			expect(response.body.status).toBe('fail');
		});
	});
});