import { Router } from 'express';
import * as paymentController from '../controllers/payment.controller.js';
import { protect } from '../middlewares/auth.middleware.js';
import { restrictTo } from '../middlewares/role.middleware.js';


const router = Router();

/**
 * @route   POST /api/v1/courses/:courseId/checkout
 * @desc    Initialize a course purchase session (or free enrollment)
 * @access  Private (Students only)
 */
router.post(
    '/courses/:courseId/checkout',
    protect,
    restrictTo('STUDENT'),
    paymentController.initializeCheckout
);

/**
 * @route   POST /api/v1/payments/webhook
 * @desc    Receive and process verified Paystack charge webhooks
 * @access  Public (Signature validated via HMAC SHA512)
 */
router.post('/payments/webhook', paymentController.handleWebhook);

/**
 * @route   GET /api/v1/payments/verify/:reference
 * @desc    Verify PAystack transaction and immediately activate enrollment
 * @access  Private (Students only)
 */
router.get(
    '/payments/verify/:reference',
    protect,
    restrictTo('STUDENT'),
    paymentController.verifyPayment
);

/**
 * @route   GET /api/v1/payments/instructor/earnings
 * @desc    Retrieve instructor earnings breakdown and withdrawal ledger
 * @access  Private (Instructors only)
 */
router.get(
    '/payments/instructor/earnings',
    protect,
    restrictTo('INSTRUCTOR'),
    paymentController.getInstructorEarnings
);

/**
 * @route   POST /api/v1/payments/instructor/withdraw
 * @desc    Submit a simulated bank withdrawal against available earnings
 * @access  Private (Instructors only)
 */
router.post(
    '/payments/instructor/withdraw',
    protect,
    restrictTo('INSTRUCTOR'),
    paymentController.requestWithdrawal
);

export default router;