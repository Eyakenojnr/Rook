import { Router } from 'express';
import * as courseController from '../controllers/course.controller.js';
import { protect } from '../middlewares/auth.middleware.js';
import { restrictTo } from '../middlewares/role.middleware.js';
import { uploadThumbnail } from '../middlewares/upload.middleware.js';


const router = Router();

/**
 * @route  GET  /api/v1/courses
 * @desc  Get a paginated, filtered list of published courses
 * @access  Public
 */
router.get('/', courseController.getCourses);

/**
 * @route  POST /api/v1/courses
 * @desc  Create a new course draft
 * @access  Private (Instructors only)
 */
router.post('/', protect, restrictTo('INSTRUCTOR'),
courseController.createCourse);

/**
 * @route  PUT /api/v1/courses/:id
 * @desc  Update course metadata
 * @access  Private (Instructor who owns this course only)
 */
router.put('/:id', protect, restrictTo('INSTRUCTOR'),
courseController.updateCourse);

/**
 * @route   PUT /api/v1/courses/:id/full
 * @desc    Atomically save course metadata, modules, and lessons in one transaction
 * @access  Private (Course Owner Instructor only)
 */
router.put(
	'/:id/full',
	protect,
	restrictTo('INSTRUCTOR'),
	courseController.saveFullCourse
);

/**
 * @route   PATCH /api/v1/courses/:id/publish
 * @desc    Toggle course between Draft and Published
 * @access  Private (Course owner Instructor only)
 */
router.patch(
    '/:id/publish',
    protect,
    restrictTo('INSTRUCTOR'),
    courseController.togglePublishedCourse
);

/**
 * @route   PATCH /api/v1/courses/:id/thumbnail
 * @desc    Upload an image thumbnail to Cloudinary for a course
 * @access  Private (Course Owner Instructor only)
 */
router.patch(
    '/:id/thumbnail',
    protect,
    restrictTo('INSTRUCTOR'),
    uploadThumbnail.single('thumbnail'),
    courseController.uploadCourseThumbnail
);

/**
 * @route   GET /api/v1/courses/instructor/my-courses
 * @desc    Get all courses created by the authenticated instructor (drafts + published)
 * @access  Private (Instructors only)
 */
router.get(
  '/instructor/my-courses',
  protect,
  restrictTo('INSTRUCTOR'),
  courseController.getInstructorCourses
);

/**
 * @route  GET  /api/v1/courses/:id
 * @desc  Get course syllabus (hides lesson videos if not enrolled or not the instructor)
 * @access  Public (uses soft authentication inside the controller)
 */
router.get('/:id', courseController.getCourseById);  // Keep /:id below static routes

/**
 * @route   DELETE /api/v1/courses/:id
 * @desc    Delete a course with zero enrollments and zero payment records
 * @access  Private (Course Owner Instructor only)
 */
router.delete(
  '/:id',
  protect,
  restrictTo('INSTRUCTOR'),
  courseController.deleteCourse
);

export default router;
