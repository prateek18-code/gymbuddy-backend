import Profile from "../models/profile.model.js";
import BuddyPreference from "../models/buddyPreference.model.js";
import User from "../models/user.model.js";
import Block from "../models/block.model.js";
import Connection from "../models/connection.model.js";
import ConnectionRequest from "../models/connectionRequest.model.js";
import BuddyPass from "../models/buddyPass.model.js";
import ApiError from "../utils/ApiError.js";

// =================================
// CONSTANTS
// =================================

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;


// =================================
// AGE CALCULATION
// =================================

const calculateAge = (dateOfBirth) => {
    if (!dateOfBirth) return null;

    const today = new Date();
    const dob = new Date(dateOfBirth);

    let age = today.getFullYear() - dob.getFullYear();

    const hasBirthdayPassed =
        today.getMonth() > dob.getMonth() ||
        (
            today.getMonth() === dob.getMonth() &&
            today.getDate() >= dob.getDate()
        );

    if (!hasBirthdayPassed) {
        age--;
    }

    return age;
};


// =================================
// DISTANCE CALCULATION
// =================================

// Haversine formula
// Returns distance in kilometers

const calculateDistance = (coordinates1, coordinates2) => {

    const [lon1, lat1] = coordinates1;
    const [lon2, lat2] = coordinates2;

    const toRadians = (degree) => degree * (Math.PI / 180);

    const earthRadius = 6371;

    const dLat = toRadians(lat2 - lat1);
    const dLon = toRadians(lon2 - lon1);

    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRadians(lat1)) *
        Math.cos(toRadians(lat2)) *
        Math.sin(dLon / 2) ** 2;

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return earthRadius * c;
};


// =================================
// GENDER MATCHING
// =================================

const matchesGender = (preferredGender, candidateGender) => {

    if (!preferredGender || preferredGender === "any") {
        return true;
    }

    return preferredGender === candidateGender;
};


// =================================
// AGE RANGE MATCHING
// =================================

const matchesAge = (ageRange, candidateAge) => {

    if (candidateAge === null) {
        return false;
    }

    if (!ageRange) {
        return true;
    }

    const { min, max } = ageRange;

    if (min !== undefined && candidateAge < min) {
        return false;
    }

    if (max !== undefined && candidateAge > max) {
        return false;
    }

    return true;
};


// =================================
// ARRAY PREFERENCE MATCHING
// =================================

const matchesArrayPreference = (preferences, candidateValue) => {

    // Empty array means no restriction
    if (!preferences || preferences.length === 0) {
        return true;
    }

    if (Array.isArray(candidateValue)) {
        return candidateValue.some((value) =>
            preferences.includes(value)
        );
    }

    return preferences.includes(candidateValue);
};


// =================================
// MUTUAL PREFERENCE MATCHING
// =================================

const matchesMutualPreferences = (
    currentProfile,
    currentPreference,
    candidateProfile,
    candidatePreference
) => {

    const currentAge = calculateAge(currentProfile.dateOfBirth);
    const candidateAge = calculateAge(candidateProfile.dateOfBirth);

    // Current user's preferences against candidate
    const currentSideMatches =
        matchesGender(
            currentPreference.preferredGender,
            candidateProfile.gender
        ) &&
        matchesAge(
            currentPreference.ageRange,
            candidateAge
        ) &&
        matchesArrayPreference(
            currentPreference.preferredGoals,
            candidateProfile.fitnessGoal
        ) &&
        matchesArrayPreference(
            currentPreference.preferredExperience,
            candidateProfile.experienceLevel
        ) &&
        matchesArrayPreference(
            currentPreference.preferredWorkoutTypes,
            candidateProfile.workoutType
        );

    if (!currentSideMatches) {
        return false;
    }

    // Candidate's preferences against current user
    const candidateSideMatches =
        matchesGender(
            candidatePreference.preferredGender,
            currentProfile.gender
        ) &&
        matchesAge(
            candidatePreference.ageRange,
            currentAge
        ) &&
        matchesArrayPreference(
            candidatePreference.preferredGoals,
            currentProfile.fitnessGoal
        ) &&
        matchesArrayPreference(
            candidatePreference.preferredExperience,
            currentProfile.experienceLevel
        ) &&
        matchesArrayPreference(
            candidatePreference.preferredWorkoutTypes,
            currentProfile.workoutType
        );

    return candidateSideMatches;
};


// =================================
// COMPATIBILITY SCORE
// =================================

const calculateCompatibilityScore = (
    currentProfile,
    currentPreference,
    candidateProfile,
    candidatePreference,
    distance
) => {

    let score = 0;

    // Fitness goal match: 35 points
    if (
        currentPreference.preferredGoals.length === 0 ||
        currentPreference.preferredGoals.includes(candidateProfile.fitnessGoal)
    ) {
        score += 35;
    }

    // Experience match: 20 points
    if (
        currentPreference.preferredExperience.length === 0 ||
        currentPreference.preferredExperience.includes(
            candidateProfile.experienceLevel
        )
    ) {
        score += 20;
    }

    // Workout type match: 30 points
    const commonWorkoutTypes = currentProfile.workoutType.filter(
        (type) => candidateProfile.workoutType.includes(type)
    );

    if (commonWorkoutTypes.length > 0) {
        score += 30;
    }

    // Distance match: 15 points
    if (distance !== null) {
        const maxDistance = Math.min(
            currentPreference.maxDistance,
            candidatePreference.maxDistance
        );

        if (distance <= maxDistance) {
            score += 15;
        }
    }

    return score;
};


// =================================
// DISCOVER BUDDIES
// =================================

export const discoverBuddies = async ({
    userId,
    page = DEFAULT_PAGE,
    limit = DEFAULT_LIMIT,
    includePassed = false,
}) => {

    // Validate pagination
    page = Number(page);
    limit = Number(limit);

    if (
        !Number.isInteger(page) ||
        !Number.isInteger(limit) ||
        page < 1 ||
        limit < 1
    ) {
        throw new ApiError(400, "Invalid pagination parameters");
    }

    limit = Math.min(limit, MAX_LIMIT);

    // Fetch current user's profile
    const currentProfile = await Profile.findOne({ userId }).lean();

    if (!currentProfile) {
        throw new ApiError(404, "Please complete your profile first");
    }

    // Fetch current user's preferences
    const currentPreference = await BuddyPreference.findOne({
        userId,
        isActive: true,
    }).lean();

    if (!currentPreference) {
        throw new ApiError(
            400,
            "Please create and activate your buddy preferences first"
        );
    }

    // Current user must have gender and DOB
    if (!currentProfile.gender || !currentProfile.dateOfBirth) {
        throw new ApiError(
            400,
            "Please complete your gender and date of birth first"
        );
    }

    // Fetch blocked relationships in both directions
    const blockedUsers = await Block.find({
        $or: [
            { blockedBy: userId },
            { blockedUser: userId },
        ],
    }).select("blockedBy blockedUser").lean();

    const blockedUserIds = new Set();

    blockedUsers.forEach((block) => {
        const otherUserId =
            block.blockedBy.toString() === userId.toString()
                ? block.blockedUser.toString()
                : block.blockedBy.toString();

        blockedUserIds.add(otherUserId);
    });

    // Fetch already connected users
    const connections = await Connection.find({
        users: userId,
        status: "active",
    }).select("users").lean();

    const connectedUserIds = new Set();

    connections.forEach((connection) => {
        connection.users.forEach((id) => {
            if (id.toString() !== userId.toString()) {
                connectedUserIds.add(id.toString());
            }
        });
    });

    // Exclude users who already have a pending request in either direction.
    const pendingRequests = await ConnectionRequest.find({
        status: "pending",
        $or: [
            { sender: userId },
            { receiver: userId },
        ],
    }).select("sender receiver").lean();

    const pendingUserIds = new Set(
        pendingRequests.map((request) =>
            request.sender.toString() === userId.toString()
                ? request.receiver.toString()
                : request.sender.toString()
        )
    );

    // Users the current user already swiped left on
    const passes = await BuddyPass.find({ user: userId })
        .select("passedUser")
        .lean();

    const passedUserIds = new Set(
        passes.map((pass) => pass.passedUser.toString())
    );

    // Fetch active buddy preferences
    const candidatePreferences = await BuddyPreference.find({
        isActive: true,
        userId: { $ne: userId },
    }).lean();

    const candidateUserIds = candidatePreferences.map(
        (preference) => preference.userId
    );

    if (candidateUserIds.length === 0) {
        return {
            buddies: [],
            pagination: {
                page,
                limit,
                total: 0,
                totalPages: 0,
            },
        };
    }

    // Fetch candidate profiles
    const candidateProfiles = await Profile.find({
        userId: { $in: candidateUserIds },
    }).lean();

    // Fetch active users only
    const activeUsers = await User.find({
        _id: { $in: candidateUserIds },
        isActive: true,
        deletedAt: null,
    }).select("name").lean();

    const userMap = new Map(
        activeUsers.map((user) => [
            user._id.toString(),
            user,
        ])
    );

    const preferenceMap = new Map(
        candidatePreferences.map((preference) => [
            preference.userId.toString(),
            preference,
        ])
    );

    // =================================
    // FILTER AND SCORE CANDIDATES
    // =================================

    const matchedBuddies = [];

    for (const candidateProfile of candidateProfiles) {

        const candidateId = candidateProfile.userId.toString();

        // Exclude self
        if (candidateId === userId.toString()) continue;

        // Exclude blocked users
        if (blockedUserIds.has(candidateId)) continue;

        // Exclude already connected users
        if (connectedUserIds.has(candidateId)) continue;

        // Exclude users with a pending request either way
        if (pendingUserIds.has(candidateId)) continue;

        // Swipe deck hides people the user swiped left on. The feed shows them again.
        const wasPassed = passedUserIds.has(candidateId);
        if (wasPassed && !includePassed) continue;

        // Users who turned their visibility off are hidden from everyone
        if (candidateProfile.isVisible === false) continue;

        // Exclude inactive or missing users
        const candidateUser = userMap.get(candidateId);

        if (!candidateUser) continue;

        // Candidate must have gender and DOB
        if (
            !candidateProfile.gender ||
            !candidateProfile.dateOfBirth
        ) {
            continue;
        }

        const candidatePreference = preferenceMap.get(candidateId);

        if (!candidatePreference) continue;

        // Check mutual compatibility
        const isCompatible = matchesMutualPreferences(
            currentProfile,
            currentPreference,
            candidateProfile,
            candidatePreference
        );

        if (!isCompatible) continue;

        // Calculate distance
        let distance = null;

        const currentCoordinates =
            currentProfile.location?.coordinates;

        const candidateCoordinates =
            candidateProfile.location?.coordinates;

        if (
            Array.isArray(currentCoordinates) &&
            currentCoordinates.length === 2 &&
            Array.isArray(candidateCoordinates) &&
            candidateCoordinates.length === 2
        ) {
            distance = calculateDistance(
                currentCoordinates,
                candidateCoordinates
            );

            const maxAllowedDistance = Math.min(
                currentPreference.maxDistance,
                candidatePreference.maxDistance
            );

            if (distance > maxAllowedDistance) {
                continue;
            }
        }

        // Calculate compatibility score
        const compatibilityScore = calculateCompatibilityScore(
            currentProfile,
            currentPreference,
            candidateProfile,
            candidatePreference,
            distance
        );

        // Return only safe public information
        matchedBuddies.push({
            userId: candidateProfile.userId,
            name: candidateUser.name,
            bio: candidateProfile.bio,
            profilePhoto: candidateProfile.profilePhoto,
            gender: candidateProfile.gender,
            fitnessGoal: candidateProfile.fitnessGoal,
            experienceLevel: candidateProfile.experienceLevel,
            workoutType: candidateProfile.workoutType,
            city: candidateProfile.city || null,
            passed: wasPassed,

            gym: {
                gymName: candidateProfile.gym?.showGymName
                    ? candidateProfile.gym.gymName
                    : null,
            },

            distanceKm: distance !== null
                ? Number(distance.toFixed(1))
                : null,

            compatibilityScore,
        });
    }

    // =================================
    // SORT RESULTS
    // =================================

    matchedBuddies.sort((a, b) => {

        // Higher compatibility first
        if (b.compatibilityScore !== a.compatibilityScore) {
            return b.compatibilityScore - a.compatibilityScore;
        }

        // Known distances before unknown distances
        if (a.distanceKm === null) return 1;
        if (b.distanceKm === null) return -1;

        // Nearest first
        return a.distanceKm - b.distanceKm;
    });

    // =================================
    // PAGINATION
    // =================================

    const total = matchedBuddies.length;

    const totalPages = Math.ceil(total / limit);

    const startIndex = (page - 1) * limit;

    const paginatedBuddies = matchedBuddies.slice(
        startIndex,
        startIndex + limit
    );

    return {
        buddies: paginatedBuddies,

        pagination: {
            page,
            limit,
            total,
            totalPages,
            hasNextPage: page < totalPages,
            hasPreviousPage: page > 1,
        },
    };
};

// =================================
// EVERYONE (Feed tab)
// =================================
//
// The swipe deck only shows people whose preferences match yours both ways and who live
// inside your distance limit. The Feed is meant to show everybody who is visible, so this
// skips those filters. Blocked and hidden people are still left out. People you are
// already connected with (or have a request with) are listed too and marked with
// `relationship`, so the app can show "Buddy" / "Requested" instead of hiding them.

const EVERYONE_POOL = 500;
const RELATION_ORDER = { none: 0, request_received: 0, request_sent: 1, connected: 2 };

const looseScore = (currentProfile, candidateProfile, distance) => {
    let score = 0;

    if (currentProfile.fitnessGoal && currentProfile.fitnessGoal === candidateProfile.fitnessGoal) score += 35;
    if (currentProfile.experienceLevel && currentProfile.experienceLevel === candidateProfile.experienceLevel) score += 20;

    const mine = currentProfile.workoutType ?? [];
    if ((candidateProfile.workoutType ?? []).some((type) => mine.includes(type))) score += 30;

    if (distance !== null && distance <= 25) score += 15;

    return score;
};

export const discoverEveryone = async ({
    userId,
    page = DEFAULT_PAGE,
    limit = DEFAULT_LIMIT,
}) => {

    page = Number(page);
    limit = Number(limit);

    if (!Number.isInteger(page) || !Number.isInteger(limit) || page < 1 || limit < 1) {
        throw new ApiError(400, "Invalid pagination parameters");
    }

    limit = Math.min(limit, MAX_LIMIT);

    const currentProfile = await Profile.findOne({ userId }).lean();

    if (!currentProfile) {
        throw new ApiError(404, "Please complete your profile first");
    }

    // Preferences are optional here: they only improve the match score
    const currentPreference = await BuddyPreference.findOne({ userId }).lean();

    const me = userId.toString();

    const [blocks, connections, pending, passes] = await Promise.all([
        Block.find({ $or: [{ blockedBy: userId }, { blockedUser: userId }] })
            .select("blockedBy blockedUser").lean(),
        Connection.find({ users: userId, status: "active" }).select("users").lean(),
        ConnectionRequest.find({ status: "pending", $or: [{ sender: userId }, { receiver: userId }] })
            .select("sender receiver").lean(),
        BuddyPass.find({ user: userId }).select("passedUser").lean(),
    ]);

    const blockedIds = blocks.map((block) =>
        block.blockedBy.toString() === me ? block.blockedUser : block.blockedBy
    );

    const connectionByUser = new Map();
    connections.forEach((connection) => {
        const other = connection.users.find((id) => id.toString() !== me);
        if (other) connectionByUser.set(other.toString(), connection._id);
    });

    const sentTo = new Set();
    const receivedFrom = new Set();
    pending.forEach((request) => {
        if (request.sender.toString() === me) sentTo.add(request.receiver.toString());
        else receivedFrom.add(request.sender.toString());
    });

    const passedIds = new Set(passes.map((pass) => pass.passedUser.toString()));

    const connectedIds = [...connectionByUser.keys()];

    // Hidden profiles are still shown to their own buddies
    const candidateProfiles = await Profile.find({
        userId: { $nin: [userId, ...blockedIds] },
        $or: [{ isVisible: { $ne: false } }, { userId: { $in: connectedIds } }],
    })
        .sort({ updatedAt: -1 })
        .limit(EVERYONE_POOL)
        .lean();

    const candidateUserIds = candidateProfiles.map((profile) => profile.userId);

    const [activeUsers, candidatePreferences] = await Promise.all([
        User.find({ _id: { $in: candidateUserIds }, isActive: true, deletedAt: null }).select("name").lean(),
        BuddyPreference.find({ userId: { $in: candidateUserIds } }).lean(),
    ]);

    const userMap = new Map(activeUsers.map((user) => [user._id.toString(), user]));
    const preferenceMap = new Map(candidatePreferences.map((item) => [item.userId.toString(), item]));

    const currentCoordinates = currentProfile.location?.coordinates;

    const people = [];

    for (const candidateProfile of candidateProfiles) {

        const candidateId = candidateProfile.userId.toString();
        const candidateUser = userMap.get(candidateId);

        if (!candidateUser) continue;

        const candidateCoordinates = candidateProfile.location?.coordinates;

        const distance =
            Array.isArray(currentCoordinates) && currentCoordinates.length === 2 &&
            Array.isArray(candidateCoordinates) && candidateCoordinates.length === 2
                ? calculateDistance(currentCoordinates, candidateCoordinates)
                : null;

        const candidatePreference = preferenceMap.get(candidateId);

        const compatibilityScore =
            currentPreference && candidatePreference
                ? calculateCompatibilityScore(
                    currentProfile,
                    {
                        ...currentPreference,
                        preferredGoals: currentPreference.preferredGoals ?? [],
                        preferredExperience: currentPreference.preferredExperience ?? [],
                    },
                    { ...candidateProfile, workoutType: candidateProfile.workoutType ?? [] },
                    candidatePreference,
                    distance
                )
                : looseScore(currentProfile, candidateProfile, distance);

        const relationship = connectionByUser.has(candidateId)
            ? "connected"
            : sentTo.has(candidateId)
                ? "request_sent"
                : receivedFrom.has(candidateId)
                    ? "request_received"
                    : "none";

        people.push({
            userId: candidateProfile.userId,
            name: candidateUser.name,
            bio: candidateProfile.bio,
            profilePhoto: candidateProfile.profilePhoto,
            gender: candidateProfile.gender,
            fitnessGoal: candidateProfile.fitnessGoal,
            experienceLevel: candidateProfile.experienceLevel,
            workoutType: candidateProfile.workoutType,
            city: candidateProfile.city || null,
            passed: passedIds.has(candidateId),
            relationship,
            connectionId: connectionByUser.get(candidateId) ?? null,

            gym: {
                gymName: candidateProfile.gym?.showGymName
                    ? candidateProfile.gym.gymName
                    : null,
            },

            distanceKm: distance !== null ? Number(distance.toFixed(1)) : null,

            compatibilityScore,
        });
    }

    people.sort((a, b) => {

        // People you can still connect with come first, existing buddies last
        const byRelation = RELATION_ORDER[a.relationship] - RELATION_ORDER[b.relationship];
        if (byRelation !== 0) return byRelation;

        if (b.compatibilityScore !== a.compatibilityScore) {
            return b.compatibilityScore - a.compatibilityScore;
        }

        if (a.distanceKm === null) return 1;
        if (b.distanceKm === null) return -1;

        return a.distanceKm - b.distanceKm;
    });

    const total = people.length;
    const totalPages = Math.ceil(total / limit);
    const startIndex = (page - 1) * limit;

    return {
        buddies: people.slice(startIndex, startIndex + limit),

        pagination: {
            page,
            limit,
            total,
            totalPages,
            hasNextPage: page < totalPages,
            hasPreviousPage: page > 1,
        },
    };
};