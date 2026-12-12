# GymBuddy – Backend

**Backend API for GymBuddy – Find Your Gym Buddy. Build Consistency. Grow Together.**

GymBuddy is a fitness-focused social platform that helps users discover compatible gym partners, build connections, and maintain consistency in their fitness journeys.

This repository contains the backend application responsible for authentication, user management, buddy discovery, matching, connections, real-time messaging, and notifications.

## 🚀 Features

### Authentication & Security
- User registration and login.
- JWT-based authentication.
- Access token and refresh token management.
- Secure password hashing using bcrypt.
- Forgot password and reset password functionality.
- Google OAuth authentication.
- Protected API routes.

### User & Profile Management
- Fitness profile management.
- Workout preferences.
- Fitness goals and experience levels.
- Gym information and location preferences.

### Buddy Discovery & Connections
- Discover potential gym buddies.
- Filter users based on fitness preferences.
- Matching and compatibility logic.
- Send and manage connection requests.
- Block and report users.

### Real-Time Communication
- Real-time messaging using Socket.IO.
- Conversation management.
- Message history.
- Unread message tracking.
- Socket-based communication authorization.

### Performance & Caching
- Redis integration.
- Access token blacklist management.
- Productive caching strategies and performance improvements.

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime |
| Express.js | Backend framework |
| MongoDB | Database |
| Mongoose | ODM |
| Redis | Caching and token management |
| Socket.IO | Real-time communication |
| JWT | Authentication |
| bcrypt | Password hashing |
| Nodemailer | Email functionality |
| EJS | Email templates |
| ImageKit | Media storage integration |

## 📁 Project Structure

```text
src/
├── config/
├── controllers/
├── models/
├── routes/
├── middlewares/
├── services/
├── sockets/
├── utils/
└── app.js

server.js
package.json
```

*The structure may evolve as development progresses.*

## ⚙️ Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/gymbuddy-backend.git
```

### 2. Navigate to the project

```bash
cd gymbuddy-backend
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure environment variables

Create a `.env` file in the root directory.

Configure the following variables according to your application setup:

```env
PORT=3000

MONGODB_URI=YOUR_MONGODB_CONNECTION_STRING

JWT_ACCESS_SECRET=YOUR_ACCESS_SECRET
JWT_REFRESH_SECRET=YOUR_REFRESH_SECRET

REDIS_URL=YOUR_REDIS_CONNECTION_URL

CLIENT_URL=YOUR_FRONTEND_URL

GOOGLE_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET=YOUR_GOOGLE_CLIENT_SECRET
GOOGLE_CALLBACK_URL=YOUR_GOOGLE_CALLBACK_URL

EMAIL_USER=YOUR_EMAIL
EMAIL_PASS=YOUR_EMAIL_CREDENTIAL

IMAGEKIT_PUBLIC_KEY=YOUR_IMAGEKIT_PUBLIC_KEY
IMAGEKIT_PRIVATE_KEY=YOUR_IMAGEKIT_PRIVATE_KEY
IMAGEKIT_URL_ENDPOINT=YOUR_IMAGEKIT_URL_ENDPOINT
```

**Important:** These are example variable names. Refer to your actual application configuration and never commit your `.env` file.

### 5. Start the development server

```bash
npm run dev
```

The backend runs on the configured port.

Default local URL:

```text
http://localhost:3000
```

## 🔗 Frontend

This backend is designed to work with the GymBuddy frontend application.

**Frontend Repository:**  
https://github.com/YOUR_USERNAME/gymbuddy-frontend

## 🔐 Security Notes

- Never expose environment variables or API secrets.
- Use secure JWT secret keys.
- Validate and sanitize incoming requests.
- Protect sensitive routes with authentication middleware.
- Apply appropriate rate limiting.
- Keep dependencies updated.

## 🚧 Project Status

GymBuddy is currently under active development. Certain integrations and features are still being tested and improved.

## 🔮 Future Improvements

- Enhanced matching algorithm.
- Improved caching strategies.
- API documentation using Swagger/OpenAPI.
- Automated testing.
- Additional security improvements.
- Production performance optimization.

## 👨‍💻 Developer

Developed with ❤️ as a full-stack development project.

**Project:** GymBuddy  
**Category:** Backend Development / REST API / Real-Time Applications
