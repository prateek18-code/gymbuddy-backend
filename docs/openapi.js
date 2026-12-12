const openapi = {
    openapi: "3.0.3",

    info: {
        title: "GymBuddy API",
        version: "1.0.0",
        description:
            "API documentation for GymBuddy - a privacy-first fitness buddy matching platform.",
    },

    servers: [
        {
            url: "http://localhost:5000",
            description: "Local development server",
        },
    ],

    tags: [
        { name: "Authentication" },
        { name: "Profile" },
        { name: "Buddy Discovery" },
        { name: "Connection Requests" },
        { name: "Connections" },
        { name: "Chat" },
        { name: "Notifications" },
        { name: "Blocks" },
        { name: "Reports" },
        { name: "Account" },
    ],

    components: {
        securitySchemes: {
            cookieAuth: {
                type: "apiKey",
                in: "cookie",
                name: "accessToken",
            },
        },

        schemas: {
            ApiResponse: {
                type: "object",
                properties: {
                    success: {
                        type: "boolean",
                        example: true,
                    },
                    message: {
                        type: "string",
                        example: "Operation successful",
                    },
                },
            },

            ApiError: {
                type: "object",
                properties: {
                    success: {
                        type: "boolean",
                        example: false,
                    },
                    message: {
                        type: "string",
                        example: "Something went wrong",
                    },
                },
            },
        },
    },

    paths: {
        "/api/auth/register": {
            post: {
                tags: ["Authentication"],
                summary: "Register a new user",
                responses: {
                    201: { description: "User registered successfully" },
                    400: { description: "Invalid input" },
                    409: { description: "Email already exists" },
                },
            },
        },

        "/api/auth/login": {
            post: {
                tags: ["Authentication"],
                summary: "Login user",
                responses: {
                    200: { description: "Login successful" },
                    401: { description: "Invalid credentials" },
                },
            },
        },

        "/api/auth/refresh-token": {
            post: {
                tags: ["Authentication"],
                summary: "Refresh access token",
                responses: {
                    200: { description: "Token refreshed" },
                    401: { description: "Invalid refresh token" },
                },
            },
        },

        "/api/auth/logout": {
            post: {
                tags: ["Authentication"],
                summary: "Logout user",
                security: [{ cookieAuth: [] }],
                responses: {
                    200: { description: "Logout successful" },
                },
            },
        },

        "/api/profile/me": {
            get: {
                tags: ["Profile"],
                summary: "Get own profile",
                security: [{ cookieAuth: [] }],
                responses: {
                    200: { description: "Profile retrieved" },
                },
            },

            patch: {
                tags: ["Profile"],
                summary: "Update own profile",
                security: [{ cookieAuth: [] }],
                responses: {
                    200: { description: "Profile updated" },
                    400: { description: "Invalid profile data" },
                },
            },
        },

        "/api/buddies/discover": {
            get: {
                tags: ["Buddy Discovery"],
                summary: "Discover compatible workout buddies",
                security: [{ cookieAuth: [] }],
                parameters: [
                    {
                        name: "page",
                        in: "query",
                        schema: { type: "integer", default: 1 },
                    },
                    {
                        name: "limit",
                        in: "query",
                        schema: { type: "integer", default: 10 },
                    },
                ],
                responses: {
                    200: { description: "Buddy suggestions retrieved" },
                },
            },
        },

        "/api/connection-requests": {
            post: {
                tags: ["Connection Requests"],
                summary: "Send connection request",
                security: [{ cookieAuth: [] }],
                responses: {
                    201: { description: "Request sent" },
                },
            },
        },

        "/api/connection-requests/received": {
            get: {
                tags: ["Connection Requests"],
                summary: "Get received requests",
                security: [{ cookieAuth: [] }],
                responses: {
                    200: { description: "Requests retrieved" },
                },
            },
        },

        "/api/connection-requests/sent": {
            get: {
                tags: ["Connection Requests"],
                summary: "Get sent requests",
                security: [{ cookieAuth: [] }],
                responses: {
                    200: { description: "Requests retrieved" },
                },
            },
        },

        "/api/connections": {
            get: {
                tags: ["Connections"],
                summary: "Get my connections",
                security: [{ cookieAuth: [] }],
                responses: {
                    200: { description: "Connections retrieved" },
                },
            },
        },

        "/api/chat/{connectionId}/messages": {
            get: {
                tags: ["Chat"],
                summary: "Get chat history",
                security: [{ cookieAuth: [] }],
                parameters: [
                    {
                        name: "connectionId",
                        in: "path",
                        required: true,
                        schema: { type: "string" },
                    },
                ],
                responses: {
                    200: { description: "Messages retrieved" },
                },
            },
        },

        "/api/notifications": {
            get: {
                tags: ["Notifications"],
                summary: "Get notifications",
                security: [{ cookieAuth: [] }],
                responses: {
                    200: { description: "Notifications retrieved" },
                },
            },
        },

        "/api/blocks": {
            get: {
                tags: ["Blocks"],
                summary: "Get blocked users",
                security: [{ cookieAuth: [] }],
                responses: {
                    200: { description: "Blocked users retrieved" },
                },
            },
        },

        "/api/reports/my-reports": {
            get: {
                tags: ["Reports"],
                summary: "Get reports submitted by current user",
                security: [{ cookieAuth: [] }],
                responses: {
                    200: { description: "Reports retrieved" },
                },
            },
        },

        "/api/account/deactivate": {
            patch: {
                tags: ["Account"],
                summary: "Deactivate account",
                security: [{ cookieAuth: [] }],
                responses: {
                    200: { description: "Account deactivated" },
                },
            },
        },

        "/api/account/delete": {
            delete: {
                tags: ["Account"],
                summary: "Permanently delete account",
                security: [{ cookieAuth: [] }],
                responses: {
                    200: { description: "Account deleted" },
                },
            },
        },
    },
};

export const swaggerSpec = openapi;
export default openapi;