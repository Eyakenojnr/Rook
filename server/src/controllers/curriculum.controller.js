import * as curriculumService from '../services/curriculum.service.js';


// Handle HTTP requests to create a new module inside a course
export const createModule = async (req, res, next) => {
    try {
        const { courseId } = req.params;
        const { title, orderIndex } = req.body;
        const instructorId = req.user.id;   // Populated by auth middleware

        if (!title || orderIndex === undefined) {
            res.status(422);  // Unprocessible Entity
            throw new Error('Module title and orderIndex are required.');
        }

        // Ensure orderIndex is a valid positive integer
        const parsedOrderIndex = parseInt(orderIndex);
        if (isNaN(parsedOrderIndex) || parsedOrderIndex < 1) {
            res.status(422);
            throw new Error('orderIndex must be a positive integer starting from 1.');
        }

        const newModule = await curriculumService.createModule(
            courseId,
            instructorId,
            title,
            parsedOrderIndex
        );

        res.status(201).json({
            status: 'success',
            data: { module: newModule },
        });
    } catch (error) {
        next(error);
    }
};

// Handle HTTP requests to create a new lesson inside a module
export const createLesson = async (req, res, next) => {
    try {
        const { moduleId } = req.params;
        const { title, content, videoUrl, orderIndex } = req.body;
        const instructorId = req.user.id;

        if (!title || orderIndex === undefined) {
            res.status(422);
            throw new Error('Lesson title and orderIndex are required.');
        }

        const parsedOrderIndex = parseInt(orderIndex);
        if (isNaN(parsedOrderIndex) || parsedOrderIndex < 1) {
            res.status(422);
            throw new Error('orderIndex must be a postive integer starting from 1.');
        }

        const newLesson = await curriculumService.createLesson(moduleId, instructorId, {
            title,
            content,
            videoUrl,
            orderIndex: parsedOrderIndex,
        });

        res.status(201).json({
            status: 'success',
            data: { lesson: newLesson },
        });
    } catch (error) {
        next(error);
    }
};

// Handles HTTP requests to update an existing lesson's content.
export const updateLesson = async (req, res, next) => {
    try {
        const { lessonId } = req.params;
        const instructorId = req.user.id;

        const lesson = await curriculumService.updateLesson(lessonId, instructorId, req.body);

        res.status(200).json({
            status: 'success',
            data: { lesson },
        });
    } catch (error) {
        next(error);
    }
};

export const updateModule = async (req, res, next) => {
    try {
        const updatedModule = await curriculumService.updateModule(
            req.params.moduleId,
            req.user.id,
            req.body.title
        );
        res.status(200).json({ status: 'success', data: { module: updatedModule } });
    } catch (error) {
        next(error);
    }
};

export const deleteModule = async (req, res, next) => {
    try {
        const result = await curriculumService.deleteModule(req.params.moduleId, req.user.id);
        res.status(200).json({ status: 'success', data: result });
    } catch (error) {
        next(error);
    }
};

export const reorderModules = async (req, res, next) => {
    try {
        const modules = await curriculumService.reorderModules(
            req.params.courseId,
            req.user.id,
            req.body.orderedIds
        );
        res.status(200).json({ status: 'success', data: { modules } });
    } catch (error) {
        next(error);
    }
};

export const deleteLesson = async (req, res, next) => {
    try {
        const result = await curriculumService.deleteLesson(req.params.lessonId, req.user.id);
        res.status(200).json({ status: 'success', data: result });
    } catch (error) {
        next(error);
    }
};

export const reorderLessons = async (req, res, next) => {
    try {
        const lessons = await curriculumService.reorderLessons(
            req.params.moduleId,
            req.user.id,
            req.body.orderedIds
        );
        res.status(200).json({ status: 'success', data: { lessons } });
    } catch (error) {
        next(error);
    }
};