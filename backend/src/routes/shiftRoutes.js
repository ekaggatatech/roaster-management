const express = require("express");
const router = express.Router();

const db = require("../config/firebase");

// POST API - Create a new shift
router.post("/", async (req, res) => {
  try {
    const { employeeId, shiftDate, startTime, endDate, endTime, status } =
      req.body;

    // Validate date
    const isValidDate = (date) => {
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return false;
      }

      const parsedDate = new Date(`${date}T00:00:00.000Z`);

      return (
        !Number.isNaN(parsedDate.getTime()) &&
        parsedDate.toISOString().slice(0, 10) === date
      );
    };

    // Validate time
    const isValidTime = (time) => {
      return typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
    };

    // Check required fields
    if (!employeeId || !shiftDate || !startTime || !endTime) {
      return res.status(400).json({
        message: "Please provide all required fields",
      });
    }

    // Check employee
    const employeeDoc = await db.collection("employees").doc(employeeId).get();

    if (!employeeDoc.exists) {
      return res.status(404).json({
        message: "Employee not found",
      });
    }

    // Default end date to shift date for older requests
    const finalEndDate = endDate ?? shiftDate;

    // Validate dates
    if (!isValidDate(shiftDate) || !isValidDate(finalEndDate)) {
      return res.status(400).json({
        message: "Invalid date. Use YYYY-MM-DD format",
      });
    }

    // Validate times
    if (!isValidTime(startTime) || !isValidTime(endTime)) {
      return res.status(400).json({
        message: "Invalid time. Use HH:mm format",
      });
    }

    // Convert to complete date-time values
    const startDateTime = new Date(`${shiftDate}T${startTime}:00.000Z`);

    const endDateTime = new Date(`${finalEndDate}T${endTime}:00.000Z`);

    // Calculate duration
    const duration = endDateTime.getTime() - startDateTime.getTime();

    if (duration <= 0) {
      return res.status(400).json({
        message: "End date and time must be later than start date and time",
      });
    }

    // Prevent shifts longer than 24 hours
    if (duration > 24 * 60 * 60 * 1000) {
      return res.status(400).json({
        message: "Shift duration cannot exceed 24 hours",
      });
    }

    // Fetch all shifts for this employee
    const existingShifts = await db
      .collection("shifts")
      .where("employeeId", "==", employeeId)
      .get();

    // Check conflicts across calendar days
    const hasConflict = existingShifts.docs.some((doc) => {
      const existingShift = doc.data();

      const existingEndDate = existingShift.endDate ?? existingShift.shiftDate;

      const existingStart = new Date(
        `${existingShift.shiftDate}T${existingShift.startTime}:00.000Z`,
      );

      const existingEnd = new Date(
        `${existingEndDate}T${existingShift.endTime}:00.000Z`,
      );

      return startDateTime < existingEnd && endDateTime > existingStart;
    });

    if (hasConflict) {
      return res.status(409).json({
        message:
          "Shift conflict! This employee already has a shift during this time.",
      });
    }

    // Check employee availability and weekly maximum hours
    const availabilityDoc = await db
      .collection("employeeAvailability")
      .doc(employeeId)
      .get();

    if (!availabilityDoc.exists) {
      return res.status(400).json({
        message: "Employee availability details not found",
      });
    }

    const availability = availabilityDoc.data();

    const maxHoursPerWeek = Number(availability.maxHoursPerWeek);

    if (!Number.isFinite(maxHoursPerWeek) || maxHoursPerWeek <= 0) {
      return res.status(400).json({
        message: "Invalid maximum weekly hours",
      });
    }

    // Check unavailable dates
    const unavailableDates = availability.unavailableDates || [];

    if (unavailableDates.includes(shiftDate)) {
      return res.status(400).json({
        message: "Employee is unavailable on this date",
      });
    }

    // Check weekday availability
    const dayNames = [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ];

    const shiftDay = new Date(`${shiftDate}T00:00:00.000Z`).getUTCDay();

    const dayName = dayNames[shiftDay];

    if (availability.weeklyAvailability?.[dayName] !== "Available") {
      return res.status(400).json({
        message: `${dayName} is not marked as Available`,
      });
    }

    // Calculate weekly hours using Monday-Sunday weeks
    const getWeekBounds = (dateString) => {
      const date = new Date(`${dateString}T00:00:00.000Z`);

      const day = date.getUTCDay();
      const difference = day === 0 ? -6 : 1 - day;

      const monday = new Date(date);
      monday.setUTCDate(date.getUTCDate() + difference);

      const nextMonday = new Date(monday);
      nextMonday.setUTCDate(monday.getUTCDate() + 7);

      return {
        weekStart: monday,
        weekEnd: nextMonday,
      };
    };

    const getHoursWithinWeek = (shift, weekStart, weekEnd) => {
      const shiftStart = new Date(
        `${shift.shiftDate}T${shift.startTime}:00.000Z`,
      );

      const shiftEnd = new Date(
        `${shift.endDate || shift.shiftDate}T${shift.endTime}:00.000Z`,
      );

      const actualStart = Math.max(shiftStart.getTime(), weekStart.getTime());

      const actualEnd = Math.min(shiftEnd.getTime(), weekEnd.getTime());

      return actualEnd > actualStart
        ? (actualEnd - actualStart) / (1000 * 60 * 60)
        : 0;
    };

    // Check every week touched by this shift
    const lastIncludedTime = endDateTime.getTime() - 1;

    let weekDate = new Date(`${shiftDate}T00:00:00.000Z`);

    const lastWeekDate = new Date(lastIncludedTime);

    while (weekDate <= lastWeekDate) {
      const weekDateString = weekDate.toISOString().slice(0, 10);

      const { weekStart, weekEnd } = getWeekBounds(weekDateString);

      const existingWeeklyHours = existingShifts.docs.reduce((total, doc) => {
        const existingShift = doc.data();

        if (existingShift.status !== "Assigned") {
          return total;
        }

        return total + getHoursWithinWeek(existingShift, weekStart, weekEnd);
      }, 0);

      const newShiftHours = getHoursWithinWeek(
        {
          shiftDate,
          startTime,
          endDate: finalEndDate,
          endTime,
        },
        weekStart,
        weekEnd,
      );

      if (existingWeeklyHours + newShiftHours > maxHoursPerWeek) {
        return res.status(400).json({
          message:
            `Weekly maximum of ${maxHoursPerWeek} hours would be exceeded. ` +
            `Existing hours: ${existingWeeklyHours}. ` +
            `Additional hours: ${newShiftHours}.`,
        });
      }

      weekDate = new Date(weekEnd);
    }

    // Prepare shift data
    const newShift = {
      employeeId,
      employeeName: employeeDoc.data().name,
      shiftDate,
      startTime,
      endDate: finalEndDate,
      endTime,
      status: status || "Assigned",
      createdAt: new Date(),
    };

    // Save shift in Firestore
    const docRef = await db.collection("shifts").add(newShift);

    res.status(201).json({
      message: "Shift created successfully",
      id: docRef.id,
      shift: newShift,
    });
  } catch (error) {
    res.status(500).json({
      message: "Error creating shift",
      error: error.message,
    });
  }
});

// GET API - Get all shifts
router.get("/", async (req, res) => {
  try {
    const snapshot = await db.collection("shifts").get();

    const shifts = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    res.status(200).json(shifts);
  } catch (error) {
    res.status(500).json({
      message: "Error fetching shifts",
      error: error.message,
    });
  }
});

// PUT API - Update an existing shift
router.put("/:id", async (req, res) => {
  try {
    const shiftId = req.params.id;

    const { shiftDate, startTime, endDate, endTime, status } = req.body;

    // Check whether the shift exists
    const shiftRef = db.collection("shifts").doc(shiftId);
    const shiftDoc = await shiftRef.get();

    if (!shiftDoc.exists) {
      return res.status(404).json({
        message: "Shift not found",
      });
    }

    const existingShift = shiftDoc.data();

    // Use existing values when a field is not provided
    const updatedShift = {
      shiftDate: shiftDate ?? existingShift.shiftDate,
      startTime: startTime ?? existingShift.startTime,
      endDate:
        endDate ??
        (shiftDate !== undefined
          ? shiftDate
          : (existingShift.endDate ?? existingShift.shiftDate)),
      endTime: endTime ?? existingShift.endTime,
      status: status ?? existingShift.status,
    };

    // Validate shift date
    const isValidDate = (date) => {
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return false;
      }

      const parsedDate = new Date(`${date}T00:00:00.000Z`);

      return (
        !Number.isNaN(parsedDate.getTime()) &&
        parsedDate.toISOString().slice(0, 10) === date
      );
    };

    // Validate shift time
    const isValidTime = (time) => {
      return typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
    };

    // Check date and time formats
    if (
      !isValidDate(updatedShift.shiftDate) ||
      !isValidDate(updatedShift.endDate) ||
      !isValidTime(updatedShift.startTime) ||
      !isValidTime(updatedShift.endTime)
    ) {
      return res.status(400).json({
        message: "Invalid shift date or time",
      });
    }

    // Convert into complete date-time values
    const startDateTime = new Date(
      `${updatedShift.shiftDate}T${updatedShift.startTime}:00.000Z`,
    );

    const endDateTime = new Date(
      `${updatedShift.endDate}T${updatedShift.endTime}:00.000Z`,
    );

    // Calculate duration
    const duration = endDateTime.getTime() - startDateTime.getTime();

    // Validate duration
    if (duration <= 0) {
      return res.status(400).json({
        message: "End date and time must be later than start date and time",
      });
    }

    // Prevent shifts longer than 24 hours
    if (duration > 24 * 60 * 60 * 1000) {
      return res.status(400).json({
        message: "Shift duration cannot exceed 24 hours",
      });
    }

    // Check for conflicts with other shifts
    const existingShifts = await db
      .collection("shifts")
      .where("employeeId", "==", existingShift.employeeId)
      .get();

    // Check conflicts across calendar days
    const hasConflict = existingShifts.docs.some((doc) => {
      // Ignore the shift currently being updated
      if (doc.id === shiftId) return false;

      const otherShift = doc.data();

      // Support older shifts without endDate
      const otherEndDate = otherShift.endDate ?? otherShift.shiftDate;

      // Convert other shift into complete date-time values
      const otherStart = new Date(
        `${otherShift.shiftDate}T${otherShift.startTime}:00.000Z`,
      );

      const otherEnd = new Date(
        `${otherEndDate}T${otherShift.endTime}:00.000Z`,
      );

      // Check whether the shifts overlap
      return startDateTime < otherEnd && endDateTime > otherStart;
    });

    if (hasConflict) {
      return res.status(409).json({
        message: "Shift conflict! Another shift overlaps with this timing.",
      });
    }

    // Update shift in Firestore
    await shiftRef.update(updatedShift);

    res.status(200).json({
      message: "Shift updated successfully",
      id: shiftId,
      shift: {
        ...existingShift,
        ...updatedShift,
      },
    });
  } catch (error) {
    res.status(500).json({
      message: "Error updating shift",
      error: error.message,
    });
  }
});

// DELETE API - Delete an existing shift
router.delete("/:id", async (req, res) => {
  try {
    const shiftId = req.params.id;

    // Check whether the shift exists
    const shiftRef = db.collection("shifts").doc(shiftId);
    const shiftDoc = await shiftRef.get();

    if (!shiftDoc.exists) {
      return res.status(404).json({
        message: "Shift not found",
      });
    }

    // Delete shift from Firestore
    await shiftRef.delete();

    res.status(200).json({
      message: "Shift deleted successfully",
      id: shiftId,
    });
  } catch (error) {
    res.status(500).json({
      message: "Error deleting shift",
      error: error.message,
    });
  }
});

// POST API - Create multiple daily shifts (Weekly / Monthly)
router.post("/bulk", async (req, res) => {
  try {
    const { employeeId, startDate, endDate, startTime, endTime } = req.body;

    const isValidDate = (date) => {
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return false;
      }

      const parsed = new Date(`${date}T00:00:00.000Z`);

      return (
        !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === date
      );
    };

    const isValidTime = (time) =>
      typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

    if (!employeeId || !startDate || !endDate || !startTime || !endTime) {
      return res.status(400).json({
        message: "Please provide employee, date range and shift timings",
      });
    }

    if (
      !isValidDate(startDate) ||
      !isValidDate(endDate) ||
      startDate > endDate
    ) {
      return res.status(400).json({
        message: "Invalid date range",
      });
    }

    if (!isValidTime(startTime) || !isValidTime(endTime)) {
      return res.status(400).json({
        message: "Invalid time. Use HH:mm format",
      });
    }

    const employeeDoc = await db.collection("employees").doc(employeeId).get();

    if (!employeeDoc.exists) {
      return res.status(404).json({
        message: "Employee not found",
      });
    }

    const availabilityDoc = await db
      .collection("employeeAvailability")
      .doc(employeeId)
      .get();

    if (!availabilityDoc.exists) {
      return res.status(400).json({
        message: "Employee availability details not found",
      });
    }

    const availability = availabilityDoc.data();
    const maxHoursPerWeek = Number(availability.maxHoursPerWeek);

    if (!Number.isFinite(maxHoursPerWeek) || maxHoursPerWeek <= 0) {
      return res.status(400).json({
        message: "Invalid maximum weekly hours",
      });
    }

    const existingSnapshot = await db
      .collection("shifts")
      .where("employeeId", "==", employeeId)
      .get();

    const existingShifts = existingSnapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    const plannedShifts = [];
    const skippedDates = [];

    const dayNames = [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ];

    const getWeekBounds = (dateString) => {
      const date = new Date(`${dateString}T00:00:00.000Z`);
      const day = date.getUTCDay();
      const difference = day === 0 ? -6 : 1 - day;

      const monday = new Date(date);
      monday.setUTCDate(date.getUTCDate() + difference);

      const nextMonday = new Date(monday);
      nextMonday.setUTCDate(monday.getUTCDate() + 7);

      return {
        weekStart: monday,
        weekEnd: nextMonday,
      };
    };

    const getShiftHoursWithinWeek = (shift, weekStart, weekEnd) => {
      const shiftStart = new Date(
        `${shift.shiftDate}T${shift.startTime}:00.000Z`,
      );

      const shiftEnd = new Date(
        `${shift.endDate || shift.shiftDate}T${shift.endTime}:00.000Z`,
      );

      const actualStart = Math.max(shiftStart.getTime(), weekStart.getTime());

      const actualEnd = Math.min(shiftEnd.getTime(), weekEnd.getTime());

      return actualEnd > actualStart
        ? (actualEnd - actualStart) / (1000 * 60 * 60)
        : 0;
    };

    const hasConflict = (newShift, otherShift) => {
      const newStart = new Date(
        `${newShift.shiftDate}T${newShift.startTime}:00.000Z`,
      );

      const newEnd = new Date(
        `${newShift.endDate}T${newShift.endTime}:00.000Z`,
      );

      const otherStart = new Date(
        `${otherShift.shiftDate}T${otherShift.startTime}:00.000Z`,
      );

      const otherEnd = new Date(
        `${otherShift.endDate || otherShift.shiftDate}T${otherShift.endTime}:00.000Z`,
      );

      return newStart < otherEnd && newEnd > otherStart;
    };

    const currentDate = new Date(`${startDate}T00:00:00.000Z`);
    const lastDate = new Date(`${endDate}T00:00:00.000Z`);

    while (currentDate <= lastDate) {
      const dateString = currentDate.toISOString().slice(0, 10);
      const dayName = dayNames[currentDate.getUTCDay()];

      // Check weekly availability
      if (availability.weeklyAvailability?.[dayName] !== "Available") {
        skippedDates.push({
          date: dateString,
          reason: `${dayName} is not marked as Available`,
        });

        currentDate.setUTCDate(currentDate.getUTCDate() + 1);
        continue;
      }

      // Check specific unavailable dates
      if ((availability.unavailableDates || []).includes(dateString)) {
        skippedDates.push({
          date: dateString,
          reason: "Employee is unavailable on this date",
        });

        currentDate.setUTCDate(currentDate.getUTCDate() + 1);
        continue;
      }

      // Calculate the end date for an overnight shift
      const shiftStart = new Date(`${dateString}T${startTime}:00.000Z`);

      let shiftEnd = new Date(`${dateString}T${endTime}:00.000Z`);

      if (shiftEnd <= shiftStart) {
        shiftEnd.setUTCDate(shiftEnd.getUTCDate() + 1);
      }

      const duration =
        (shiftEnd.getTime() - shiftStart.getTime()) / (1000 * 60 * 60);

      if (duration > 24) {
        skippedDates.push({
          date: dateString,
          reason: "Shift duration cannot exceed 24 hours",
        });

        currentDate.setUTCDate(currentDate.getUTCDate() + 1);
        continue;
      }

      const newShift = {
        employeeId,
        employeeName: employeeDoc.data().name,
        shiftDate: dateString,
        startTime,
        endDate: shiftEnd.toISOString().slice(0, 10),
        endTime,
        status: "Assigned",
        createdAt: new Date(),
      };

      // Check conflicts with existing and newly planned shifts
      const allShifts = [...existingShifts, ...plannedShifts];

      if (allShifts.some((shift) => hasConflict(newShift, shift))) {
        skippedDates.push({
          date: dateString,
          reason: "An existing shift conflicts with this timing",
        });

        currentDate.setUTCDate(currentDate.getUTCDate() + 1);
        continue;
      }

      // Check weekly hours for this specific week
      const { weekStart, weekEnd } = getWeekBounds(dateString);

      const existingWeeklyHours = existingShifts.reduce((total, shift) => {
        if (shift.status !== "Assigned") return total;

        return total + getShiftHoursWithinWeek(shift, weekStart, weekEnd);
      }, 0);

      const plannedWeeklyHours = plannedShifts.reduce((total, shift) => {
        return total + getShiftHoursWithinWeek(shift, weekStart, weekEnd);
      }, 0);

      const newShiftHours = getShiftHoursWithinWeek(
        newShift,
        weekStart,
        weekEnd,
      );

      if (
        existingWeeklyHours + plannedWeeklyHours + newShiftHours >
        maxHoursPerWeek
      ) {
        skippedDates.push({
          date: dateString,
          reason: `Weekly maximum of ${maxHoursPerWeek} hours would be exceeded`,
        });

        currentDate.setUTCDate(currentDate.getUTCDate() + 1);
        continue;
      }

      plannedShifts.push(newShift);

      currentDate.setUTCDate(currentDate.getUTCDate() + 1);
    }

    // Save all eligible shifts together
    if (plannedShifts.length > 0) {
      const batch = db.batch();

      plannedShifts.forEach((shift) => {
        const shiftRef = db.collection("shifts").doc();
        batch.set(shiftRef, shift);
      });

      await batch.commit();
    }

    return res.status(200).json({
      message: "Bulk shift creation completed",
      employeeId,
      createdCount: plannedShifts.length,
      skippedCount: skippedDates.length,
      createdShifts: plannedShifts,
      skippedDates,
    });
  } catch (error) {
    console.error("Bulk shift creation error:", error);

    return res.status(500).json({
      message: "Error creating bulk shifts",
      error: error.message,
    });
  }
});

module.exports = router;
