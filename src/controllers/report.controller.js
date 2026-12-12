import Report from "../models/report.model.js";
import User from "../models/user.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import mongoose from "mongoose";

const validReasons = [
    "harassment",
    "fake-profile",
    "inappropriate-behaviour",
    "spam",
    "impersonation",
    "other",
];

// ========================================
// REPORT USER
// ========================================

export const reportUser = asyncHandler(async (req, res) => {
    const reportedBy = req.user._id;
    const { userId } = req.params;
    const { reason, description } = req.body;

    // Validate target user ID
    if (!mongoose.Types.ObjectId.isValid(userId)) {
        throw new ApiError(400, "Invalid user ID");
    }

    if (reportedBy.toString() === userId) {
        throw new ApiError(400, "You cannot report yourself");
    }

    // Validate reason
    if (!validReasons.includes(reason)) {
        throw new ApiError(400, "Invalid report reason");
    }

    // Validate description
    if (
        description !== undefined &&
        (typeof description !== "string" || description.trim().length > 1000)
    ) {
        throw new ApiError(400, "Description must be a string of maximum 1000 characters");
    }

    // Check whether reported user exists
    const reportedUser = await User.findOne({
        _id: userId,
        isActive: true,
        deletedAt: null,
    });

    if (!reportedUser) {
        throw new ApiError(404, "User not found");
    }

    const report = await Report.create({
        reportedBy,
        reportedUser: userId,
        reason,
        description: description?.trim() || "",
    });

    res.status(201).json({
        success: true,
        message: "Report submitted successfully",
        data: {
            reportId: report._id,
            reason: report.reason,
            status: report.status,
            createdAt: report.createdAt,
        },
    });
});


// ========================================
// GET MY REPORTS
// ========================================

export const getMyReports = asyncHandler(async (req, res) => {
    const reports = await Report.find({
        reportedBy: req.user._id,
    })
        .select("reportedUser reason description status createdAt reviewedAt")
        .populate("reportedUser", "name")
        .sort({ createdAt: -1 });

    res.status(200).json({
        success: true,
        count: reports.length,
        data: reports,
    });
});