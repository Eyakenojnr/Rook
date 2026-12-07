import bcrypt from "bcryptjs";
import jwt from 'jsonwebtoken';
import { db } from "../config/db.js";
import AppError from "../utils/appError.js";


// Helper function to sign a secure JWT
const generateToken = (userId, role) => {
    return jwt.sign(
        { id: userId, role },
        process.env.JWT_SECRET || 'gibberish_secret_key',
        { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
    );
};

// Handle user registration business logic
export const registerUser = async (name, email, password, role) => {
    // Check if user already exists
    const existingUser = await db.user.findUnique({ where: { email } });
    if (existingUser) {
        throw new AppError("An account with this email already exists.", 400);
    }

    // Hash password using standard 12 salt rounds and 4 salt rounds for integration test
    const saltRounds = process.env.NODE_ENV === 'test' ? 4 : 12;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    // Save new user record
    const newUser = await db.user.create({
        data: {
            name,
            email,
            passwordHash,
            role,
        },
    });

    // Generate a session token & exclude passwordHash from the returned user object
    const token = generateToken(newUser.id, newUser.role);
    const { passwordHash: _, ...userWithoutPassword } = newUser;

    return { user: userWithoutPassword, token };
};

// Handle user login and credential verification logic
export const loginUser = async (email, password) => {
    // Find the user via email
    const user = await db.user.findUnique({ where: { email } });
    if (!user) {
        throw new AppError("Invalid email or password.", 400);
    }

    // Verify password against the stored bcrypt hash
    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
        throw new AppError("Invalid email or password.", 400);
    }

    const token = generateToken(user.id, user.role);
    const { passwordHash: _, ...userWithoutPassword } = user;

    return { user: userWithoutPassword, token };
};
