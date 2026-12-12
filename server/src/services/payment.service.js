import crypto from 'crypto';
import { db } from '../config/db.js';
import AppError from '../utils/appError.js';
import * as progressService from './progress.service.js';


/**
 * Initializes a course checkout session.
 * If the course is free, enrolls the student immediately.
 * If paid, calls Paystack API and generates an authorization checkout URL.
 */
export const initializeCourseCheckout = async (studentId, courseId) => {
    // Fetch course details
    const course = await db.course.findUnique({
        where: { id: parseInt(courseId) },
        select: {
            id: true,
            title: true,
            price: true,
            isPublished: true,
        },
    });

    if (!course) {
        throw new AppError('Course not found.', 404);
    }

    if (!course.isPublished) {
        throw new AppError('Access denied. You cannot purchase an unpublished course.', 403);
    }

    // Fetch student details
    const student = await db.user.findUnique({
        where: { id: studentId },
        select: { id: true, email: true, name: true },
    });

    if (!student) {
        throw new AppError('Student profile not found.', 404);
    }

    // Verify the student is not already enrolled
    const existingEnrollment = await db.enrollment.findUnique({
        where: {
            studentId_courseId: {
                studentId,
                courseId: course.id,
            },
        },
    });

    if (existingEnrollment) {
        throw new AppError('You are already enrolled in this course.', 400);
    }

    const numericPrice = Number(course.price);

    // Handle free courses (price <= 0): Enroll immediately
    if (numericPrice <= 0) {
        const enrollment = await progressService.enrollInCourse(studentId, course.id);
        return {
            isFree: true,
            message: 'Enrolled successfully in free course.',
            enrollment,
        };
    }

    // Handle paid courses: Paystack expects amount in Kobo
    const amountInKobo = Math.round(numericPrice * 100);

    // Generate unique traceable merchant refrence code
    const reference = `ROOK_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    // Call Paystack transaction initiialization API
    const paystackResponse = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            email: student.email,
            amount: amountInKobo,
            reference,
            currency: 'NGN',
            callback_url: `${process.env.CLIENT_URL || 'http://localhost:5173'}/courses/${course.id}`,
            metadata: {
                studentId: student.id,
                courseId: course.id,
                courseTitle: course.title,
            },
        }),
    });

    const paystackData = await paystackResponse.json();

    if (!paystackData.status) {
        throw new AppError(`Paystack initialization failed: ${paystackData.message}`, 502);
    }

    // Record a PENDING payment for financial audit and tracking
    await db.payment.create({
        data: {
            reference,
            amount: course.price,
            currency: 'NGN',
            status: 'PENDING',
            studentId,
            courseId: course.id,
        },
    });

    return {
        isFree: false,
        authorizationUrl: paystackData.data.authorization_url,
        reference,
        accessCode: paystackData.data.access_code,
        amount: course.price,
        currency: 'NGN',
    };
};

/**
 * Handles incoming Paystack Webhook events with cryptographic signature verification.
 * Enforces atomic idempotency using PostgreSQL transactions.
 */
export const handlePaystackWebhook = async (payload, signatureHeader) => {
    // Cryptographic HMAC SHA512 signature verification
    const calculatedHash = crypto
        .createHmac('sha512', process.env.PAYSTACK_SECRET_KEY)
        .update(JSON.stringify(payload))
        .digest('hex');

    if (calculatedHash !== signatureHeader) {
        throw new AppError('Invalid webhook signature. Security verification failed.', 401);
    }

    // Filter for charge.success event
    if (payload.event !== 'charge.success') {
        return { processed: false, reason: `Ignored event: ${payload.event}` };
    }

    const { reference, metadata } = payload.data;
    const studentId = parseInt(metadata?.studentId);
    const courseId = parseInt(metadata?.courseId);

    if (!reference || isNaN(studentId) || isNaN(courseId)) {
        throw new AppError('Webhook metadata missing student or course identifiers.', 422);
    }

    // Idempotency check
    const existingPayment = await db.payment.findUnique({
        where: { reference },
    });

    if (existingPayment && existingPayment.status === 'SUCCESS') {
        return { alreadyProcessed: true, reference };
    }

    // High-performance batch array transaction (single SQL pipeline)
    // Sends all queries to PostgreSQL in one atomic roundtrip
    const paymentQuery = existingPayment
        ? db.payment.update({
            where: { reference },
            data: { status: 'SUCCESS' },
          })
        : db.payment.create({
            data: {
                reference,
                amount: Number(payload.data.amount) / 100,
                currency: payload.data.currency || 'NGN',
                status:'SUCCESS',
                studentId,
                courseId,
            },
        });

    const enrollmentQuery = db.enrollment.upsert({
        where: {
            studentId_courseId: { studentId, courseId },
        },
        update: {},  // Already enrolled -> do nothing
        create: {
            studentId,
            courseId,
        },
    });

    // Execute both queries atomically in a single batch
    await db.$transaction([paymentQuery, enrollmentQuery]);

    return { success: true, reference, studentId, courseId };
};

/**
 * Verifies a transaction reference directly with Paystack's API.
 * Enforces ownership (IDOR prevention) and atomically creates the enrollment.
 */
export const verifyPaymentTransaction = async (reference, studentId) => {
    // Check local payment record
    const existingPayment = await db.payment.findUnique({
        where: { reference },
    });

    // Security Check (IDOR Prevention): Must run before calling Paystack
    if (existingPayment && existingPayment.studentId !== studentId) {
        throw new AppError('Access denied. This payment reference does not belong to you.', 403);
    }

    // Idempotency check
    if (existingPayment && existingPayment.status === 'SUCCESS') {
        await db.enrollment.upsert({
            where: {
                studentId_courseId: { studentId, courseId: existingPayment.courseId },
            },
            update: {},
            create: { studentId, courseId: existingPayment.courseId },
        });

        return {
            alreadyVerified: true,
            courseId: existingPayment.courseId,
        };
    }

    // Call Paystack's Transaction Verification API
    const paystackRes = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
                'Content-Type': 'application/json',
            },
        }
    );

    const paystackData = await paystackRes.json();

    if (!paystackRes.ok || !paystackData.status || paystackData.data?.status !== 'success') {
        throw new AppError('Payment verification failed or transaction was not completed.', 400);
    }

    // Verify payer identity from Paystack metadata
    const metadataStudentId = parseInt(paystackData.data.metadata?.studentId);
    if (!isNaN(metadataStudentId) && metadataStudentId !== studentId) {
        throw new AppError('Access denied. Transaction belongs to a different user.', 403);
    }

    const courseId = parseInt(paystackData.data.metadata?.courseId || existingPayment?.courseId);
    if (isNaN(courseId)) {
        throw new AppError('Invalid transaction metadata. Cannot identify target course.', 422);
    }

    // Atomic DB Update & Enrollment
    await db.$transaction([
        db.payment.upsert({
            where: { reference },
            update: { status: 'SUCCESS' },
            create: {
                reference,
                amount: Number(paystackData.data.amount) / 100,
                currency: paystackData.data.currency || 'NGN',
                status: 'SUCCESS',
                studentId,
                courseId,
            },
        }),
        db.enrollment.upsert({
            where: {
                studentId_courseId: { studentId, courseId },
            },
            update: {},
            create: {
                studentId,
                courseId,
            },
        }),
    ]);

    return {
        success: true,
        courseId,
    };
};

/**
 * Computes instructor earnings breakdown, available balance, and withdrawal history.
 */
export const getInstructorEarnings = async (instructorId) => {
    // Fetch successful payments for courses owned by this instructor, plus withdrawal history
    const [payments, withdrawals] = await Promise.all([
        db.payment.findMany({
            where: {
                status: 'SUCCESS',
                course: { instructorId },
            },
            select: {
                id: true,
                reference: true,
                amount: true,
                currency: true,
                createdAt: true,
                course: {
                    select: { id: true, title: true },
                },
                student: {
                    select: { id: true, name: true, email: true },
                },
            },
            orderBy: { createdAt: 'desc' },
        }),
        db.withdrawal.findMany({
            where: { instructorId },
            orderBy: { createdAt: 'desc' },
        }),
    ]);

    // Calculate totals in integer Kobo to prevent IEEE-754 floating-point drift
    const totalEarningsKobo = payments.reduce(
        (sum, p) => sum + Math.round(Number(p.amount) * 100),
        0
    );

    const totalWithdrawnKobo = withdrawals
        .filter((w) => w.status === 'COMPLETED' || w.status === 'PENDING')
        .reduce((sum, w) => sum + Math.round(Number(w.amount) * 100),0);

    const availableBalanceKobo = Math.max(totalEarningsKobo - totalWithdrawnKobo, 0);

    // Build per-course revenue breakdown
    const courseMap = new Map();
    payments.forEach((p) => {
        const existing = courseMap.get(p.course.id) || {
            courseId: p.course.id,
            courseTitle: p.course.title,
            salesCount: 0,
            revenueKobo: 0,
        };
        existing.salesCount += 1;
        existing.revenueKobo += Math.round(Number(p.amount) * 100);
        courseMap.set(p.course.id, existing);
    });

    courseBreakdown = Array.from(courseMap.values()).map((c) => ({
        courseId: c.courseId,
        courseTitle: c.courseTitle,
        salesCount: c.salesCount,
        revenue: c.revenueKobo / 100,
    }));

    return {
        summary: {
            currency: 'NGN',
            totalEarnings: totalEarningsKobo / 100,
            totalWithdrawn: totalWithdrawnKobo / 100,
            availableBalance: availableBalanceKobo / 100,
            totalSales: payments.length,
        },
        courseBreakdown,
        recentTransactions: payments.map((p) => ({
            ...p,
            amount: Number(p.amount),
        })),
        withdrawals: withdrawals.map((w) => ({
            ...w,
            amount: Number(w.amount),
        })),
    };
};

/**
 * Process a simulated instructor withdrawal with row-level locking to prevent double-withdrawals.
 */
export const requestInstructorWithdrawal = async (
    instructorId,
    { amount, bankName, accountNumber, accountName }
) => {
    const numericAmount = Number(amount);
    if (isNaN(numericAmount) || numericAmount < 100) {
        throw new AppError('Minimum withdrawal amount is ₦100.00', 422);
    }

    if (!bankName?.trim() || !accountNumber?.trim() || !accountName?.trim()) {
        throw new AppError('Bank name, account number, and account name are required.', 422);
    }

    // Validate 10-digit Nigerian NUBAN account number format
    if (!/^\d{10}$/.test(accountNumber.trim())) {
        throw new AppError('Account number must be a valid 10-digit NUBAN number.', 422);
    }

    const requestedKobo = Math.round(numericAmount * 100);

    // Interactive transaction with row-level lock on this instructor's user row
    return await db.$transaction(
        async (tx) => {
            // Lock only this instructor's row so concurrent withrawals serialize safely
            await tx.$executeRaw`SELECT id FROM users WHERE id = ${instructorId} FOR UPDATE`;

            const [earningsAgg, withdrawalsAgg] = await Promise.all([
                tx.payment.aggregate({
                    where: {
                        status: 'SUCCESS',
                        course: { instructorId },
                    },
                    _sum: { amount: true },
                }),
                tx.withdrawal.aggregate({
                    where: {
                        instructorId,
                        status: { in: ['PENDING', 'COMPLETED'] },
                    },
                    _sum: { amount: true },
                }),
            ]);

            const totalEarningsKobo = Math.round(Number(earningsAgg._sum.amount || 0) * 100);
            const totalWithdrawnKobo = Math.round(Number(withdrawalsAgg._sum.amount || 0) * 100);
            const availableKobo = totalEarningsKobo - totalWithdrawnKobo;

            if (requestedKobo > availableKobo) {
                throw new AppError(
                    `Insufficient available balance. Available: ₦${(availableKobo / 100).toFixed(2)}.`,
                    400
                );
            }

            const withdrawal = await tx.withdrawal.create({
                data: {
                    instructorId,
                    amount: requestedKobo / 100,
                    currency: 'NGN',
                    bankName: bankName.trim(),
                    accountNumber: accountNumber.trim(),
                    accountName: accountName.trim(),
                    status: 'COMPLETED', // simulated instant payout
                },
            });

            return {
                withdrawal: {
                    ...withdrawal,
                    amount: Number(withdrawal.amount),
                },
                remainingBalance: (availableKobo - requestedKobo) / 100,
            };
        },
        { maxWait: 5000, timeout: 10000 }
    );
};