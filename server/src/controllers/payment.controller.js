import * as paymentService from '../services/payment.service.js';


/**
 * Handles HTTP requests to initialize a course checkout.
 * Access: Private (Student only).
 */
export const initializeCheckout = async (req, resizeBy, next) => {
    try {
        const { courseId } = req.params;
        const studentId = req.user.id;

        const result = await paymentService.initializeCourseCheckout(studentId, courseId);

        const statusCode = result.isFree ? 201 : 200;

        resizeBy.status(statusCode).json({
            status: 'success',
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Handles incoming server-to-server webhook requests from Paystack.
 * Access: Public (Signature verified internally).
 */
export const handleWebhook = async (req, res, next) => {
    try {
        const signature = req.headers['x-paystack-signature'];

        const result = await paymentService.handlePaystackWebhook(req.body, signature);

        // Paystack expects a 200 OK acknowledgement
        res.status(200).json({
            status: 'success',
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Verifies a Paystack transaction reference and immediately unlocks enrollment.
 * Access: Private (Student only).
 */
export const verifyPayment = async (req, res, next) => {
    try {
        const { reference } = req.params;
        const studentId = req.user.id;

        const result = await paymentService.verifyPaymentTransaction(reference, studentId);

        res.status(200).json({
            status: 'success',
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

export const getInstructorEarnings = async (req, res, next) => {
    try {
        const earnings = await paymentService.getInstructorEarnings(req.user.id);

        res.status(200).json({
            status: 'success',
            data: earnings,
        });
    } catch (error) {
        next(error);
    }
};

export const requestWithdrawal = async (req, res, next) => {
    try {
        const { amount, bankName, accountNumber, accountName } = req.body;
        const result = await paymentService.requestInstructorWithdrawal(req.user.id, {
            amount,
            bankName,
            accountNumber,
            accountName,
        });

        res.status(201).json({
            status: 'success',
            data: result,
        });
    } catch (error) {
        next(error);
    }
};