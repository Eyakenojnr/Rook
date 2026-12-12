/**
 * Capitalizes the first letter of each word in a name string.
 */
export const formatName = (name) => {
    if (!name) return '';
    return name
        .trim()
        .split(/\s+/)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(' ');
};

/**
 * Extracts the first letter of the first name and the first letter of the last name in caps.
 */
export const getAvatarInitials = (name) => {
    if (!name) return 'U';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0][0].toUpperCase();
    const firstInitial = parts[0][0];
    const lastInitial = parts[parts.length - 1][0];
    return `${firstInitial}${lastInitial}`.toUpperCase();
};

/**
 * Formats a numeric/decimal price uniformly in Nigerian Naira (NGN).
 */
export const formatCurrency = (amount, { zeroAsFree = false } = {}) => {
    const num = Number(amount);
    if (isNaN(num)) return zeroAsFree ? 'Free' : '₦0.00';
    if (zeroAsFree && num == 0) return 'Free';

    return `₦${num.toLocaleString('en-NG', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
};