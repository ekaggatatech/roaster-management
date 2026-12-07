import { useState, useEffect } from "react";
import "./ShiftManagement.css";

function ShiftManagement() {
  const [shifts, setShifts] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);

  // Employee search state for Shift List
  const [searchEmployee, setSearchEmployee] = useState("");

  const [selectedMonth, setSelectedMonth] = useState(
    new Date().toISOString().slice(0, 7),
  );

  const [currentPage, setCurrentPage] = useState(1);
  const shiftsPerPage = 5;

  // Form state
  const [employeeId, setEmployeeId] = useState("");
  const [shiftDate, setShiftDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [endDate, setEndDate] = useState("");

  const [editShiftId, setEditShiftId] = useState(null);
  const [isEditing, setIsEditing] = useState(false);

  // Shift Type and Date Range States
  const [shiftType, setShiftType] = useState("Daily");

  // Calculate dates based on selected shift type
  const calculateShiftDates = (type, selectedDate) => {
    if (!selectedDate) {
      setShiftDate("");
      setEndDate("");
      return;
    }

    const date = new Date(`${selectedDate}T00:00:00`);

    let startDate = new Date(date);
    let endDate = new Date(date);

    if (type === "Weekly") {
      const day = date.getDay();
      const difference = day === 0 ? -6 : 1 - day;

      startDate.setDate(date.getDate() + difference);

      endDate = new Date(startDate);
      endDate.setDate(startDate.getDate() + 6);
    } else if (type === "Monthly") {
      startDate = new Date(date.getFullYear(), date.getMonth(), 1);

      endDate = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    }

    const formatDate = (value) => {
      const year = value.getFullYear();
      const month = String(value.getMonth() + 1).padStart(2, "0");
      const day = String(value.getDate()).padStart(2, "0");

      return `${year}-${month}-${day}`;
    };

    setShiftDate(formatDate(startDate));
    setEndDate(formatDate(endDate));
  };

  // Filter shifts by employee name and selected month
  const filteredShifts = shifts.filter((shift) => {
    const employeeName =
      shift.employeeName ||
      employees.find(
        (employee) => String(employee.id) === String(shift.employeeId),
      )?.name ||
      "";

    const matchesEmployee = employeeName
      .toLowerCase()
      .includes(searchEmployee.trim().toLowerCase());

    const matchesMonth = shift.shiftDate?.slice(0, 7) === selectedMonth;

    return matchesEmployee && matchesMonth;
  });

  // Pagination calculations
  const totalPages = Math.ceil(filteredShifts.length / shiftsPerPage);

  const indexOfLastShift = currentPage * shiftsPerPage;
  const indexOfFirstShift = indexOfLastShift - shiftsPerPage;

  const currentShifts = filteredShifts.slice(
    indexOfFirstShift,
    indexOfLastShift,
  );

  // Fetch employees
  const fetchEmployees = async () => {
    try {
      const response = await fetch("http://localhost:5000/api/employees");

      if (!response.ok) {
        throw new Error("Failed to fetch employees");
      }

      const data = await response.json();
      setEmployees(data);
    } catch (error) {
      console.error("Error fetching employees:", error);
    }
  };

  // Fetch shifts
  const fetchShifts = async () => {
    try {
      const response = await fetch("http://localhost:5000/api/shifts");

      if (!response.ok) {
        throw new Error("Failed to fetch shifts");
      }

      const data = await response.json();
      setShifts(data);
    } catch (error) {
      console.error("Error fetching shifts:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEmployees();
    fetchShifts();
  }, []);

  // Automatically calculate end time (+9 hours)
  const handleStartTimeChange = (e) => {
    const selectedTime = e.target.value;
    setStartTime(selectedTime);

    if (selectedTime && shiftDate) {
      const startDateTime = new Date(`${shiftDate}T${selectedTime}:00`);

      const endDateTime = new Date(
        startDateTime.getTime() + 9 * 60 * 60 * 1000,
      );

      const formattedEndTime =
        `${String(endDateTime.getHours()).padStart(2, "0")}:` +
        `${String(endDateTime.getMinutes()).padStart(2, "0")}`;

      setEndTime(formattedEndTime);

      // For Daily shifts, handle overnight dates automatically.
      if (shiftType === "Daily") {
        const formattedEndDate = [
          endDateTime.getFullYear(),
          String(endDateTime.getMonth() + 1).padStart(2, "0"),
          String(endDateTime.getDate()).padStart(2, "0"),
        ].join("-");

        setEndDate(formattedEndDate);
      }
    } else {
      setEndTime("");
    }
  };
  // Handle selected start date
  const handleShiftDateChange = (e) => {
    const selectedDate = e.target.value;

    calculateShiftDates(shiftType, selectedDate);

    if (selectedDate && startTime) {
      const date = new Date(`${selectedDate}T${startTime}:00`);

      const endDateTime = new Date(date.getTime() + 9 * 60 * 60 * 1000);

      const formattedEndTime =
        `${String(endDateTime.getHours()).padStart(2, "0")}:` +
        `${String(endDateTime.getMinutes()).padStart(2, "0")}`;

      setEndTime(formattedEndTime);

      if (shiftType === "Daily") {
        const formattedEndDate = [
          endDateTime.getFullYear(),
          String(endDateTime.getMonth() + 1).padStart(2, "0"),
          String(endDateTime.getDate()).padStart(2, "0"),
        ].join("-");

        setEndDate(formattedEndDate);
      }
    }
  };
  // Clear form
  const resetForm = () => {
    setEmployeeId("");
    setShiftDate("");
    setStartTime("");
    setEndDate("");
    setEndTime("");
    setEditShiftId(null);
    setIsEditing(false);
  };

  // Create Daily, Weekly or Monthly shift
  const handleAddShift = async (e) => {
    e.preventDefault();

    if (endDate < shiftDate) {
      alert("End Date cannot be earlier than Start Date");
      return;
    }

    try {
      const isBulkShift = shiftType === "Weekly" || shiftType === "Monthly";

      const apiUrl = isBulkShift
        ? "http://localhost:5000/api/shifts/bulk"
        : "http://localhost:5000/api/shifts";

      const requestBody = isBulkShift
        ? {
            employeeId,
            startDate: shiftDate,
            endDate: endDate,
            startTime,
            endTime,
          }
        : {
            employeeId,
            shiftDate,
            startTime,
            endDate,
            endTime,
            status: "Assigned",
          };

      const response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to create shift");
      }

      if (isBulkShift) {
        const skippedDetails = (data.skippedDates || [])
          .map((item) => `${item.date}: ${item.reason}`)
          .join("\n");

        alert(
          `Bulk shift creation completed!\n\n` +
            `Created: ${data.createdCount}\n` +
            `Skipped: ${data.skippedCount}` +
            (skippedDetails ? `\n\nSkipped Details:\n${skippedDetails}` : ""),
        );
      } else {
        alert("Shift assigned successfully!");
      }

      resetForm();
      await fetchShifts();
    } catch (error) {
      console.error("Error creating shift:", error);
      alert(error.message);
    }
  };

  // Edit shift
  const handleEditShift = (shift) => {
    setEditShiftId(shift.id);
    setEmployeeId(String(shift.employeeId));
    setShiftDate(shift.shiftDate.slice(0, 10));
    setEndDate(shift.endDate?.slice(0, 10) || shift.shiftDate.slice(0, 10));
    setStartTime(shift.startTime.slice(0, 5));
    setEndTime(shift.endTime.slice(0, 5));
    setIsEditing(true);
  };

  // Update shift
  const handleUpdateShift = async (e) => {
    e.preventDefault();

    try {
      const response = await fetch(
        `http://localhost:5000/api/shifts/${editShiftId}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            employeeId,
            shiftDate,
            startTime,
            endDate,
            endTime,
            status: "Assigned",
          }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to update shift");
      }

      alert("Shift updated successfully!");

      resetForm();
      await fetchShifts();
    } catch (error) {
      console.error("Error updating shift:", error);
      alert(error.message);
    }
  };

  // Delete shift
  const handleDeleteShift = async (id) => {
    const confirmDelete = window.confirm(
      "Are you sure you want to delete this shift?",
    );

    if (!confirmDelete) return;

    try {
      const response = await fetch(`http://localhost:5000/api/shifts/${id}`, {
        method: "DELETE",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to delete shift");
      }

      alert("Shift deleted successfully!");

      await fetchShifts();
    } catch (error) {
      console.error("Error deleting shift:", error);
      alert(error.message);
    }
  };

  return (
    <div className="shift-container">
      <h1>Shift Management</h1>
      <p className="shift-description">Manage employee shifts and schedules.</p>

      {/* Shift Form */}
      <div className="shift-form-card">
        <h2>{isEditing ? "Edit Shift" : "Create New Shift"}</h2>

        <form
          className="shift-form"
          onSubmit={isEditing ? handleUpdateShift : handleAddShift}
        >
          <div className="shift-form-group">
            <label>Employee</label>
            <select
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              required
            >
              <option value="">Select Employee</option>

              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name}
                </option>
              ))}
            </select>
          </div>

          <div className="shift-form-group">
            <label>Shift Type</label>

            <select
              value={shiftType}
              onChange={(e) => {
                const selectedType = e.target.value;

                setShiftType(selectedType);

                if (shiftDate) {
                  calculateShiftDates(selectedType, shiftDate);
                }
              }}
              disabled={isEditing}
            >
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
            </select>
          </div>

          <div className="shift-form-group">
            <label>Start Date</label>
            <input
              type="date"
              value={shiftDate}
              onChange={handleShiftDateChange}
              required
            />
          </div>

          <div className="shift-form-group">
            <label>End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              min={shiftDate || undefined}
              readOnly
              required
            />
          </div>

          <div className="shift-form-group">
            <label>Start Time</label>
            <input
              type="time"
              value={startTime}
              onChange={handleStartTimeChange}
              required
            />
          </div>

          <div className="shift-form-group">
            <label>End Time</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              required
            />
          </div>

          <div className="shift-form-actions">
            <button type="submit">
              {isEditing ? "Update Shift" : "Assign Shift"}
            </button>

            {isEditing && (
              <button
                type="button"
                className="shift-cancel-btn"
                onClick={resetForm}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Shift List */}
      {/* Shift List */}
      <div className="shift-section">
        <h2>Shift List</h2>
        <div className="shift-filter-controls">
          <label htmlFor="searchEmployee">Search Employee:</label>
          <div className="employee-search-box">
            <input
              id="searchEmployee"
              type="text"
              value={searchEmployee}
              onChange={(e) => setSearchEmployee(e.target.value)}
              placeholder="Search employee by name..."
            />

            <span className="search-icon">🔍</span>
          </div>

          <div className="month-filter">
            <label htmlFor="shiftMonth">Filter by Month:</label>

            <input
              id="shiftMonth"
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                setSelectedMonth(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>
        </div>

        {loading ? (
          <p>Loading shifts...</p>
        ) : filteredShifts.length === 0 ? (
          <p>
            {searchEmployee.trim()
              ? "No shifts found for this employee."
              : "No shifts found."}
          </p>
        ) : (
          <>
            <div className="shift-table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Employee Name</th>
                    <th>Start Date</th>
                    <th>Start Time</th>
                    <th>End Date</th>
                    <th>End Time</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {currentShifts.map((shift) => (
                    <tr key={shift.id}>
                      <td>
                        {shift.employeeName ||
                          employees.find(
                            (employee) =>
                              String(employee.id) === String(shift.employeeId),
                          )?.name ||
                          "Unknown Employee"}
                      </td>
                      <td>{shift.shiftDate}</td>
                      <td>{shift.startTime}</td>
                      <td>{shift.endDate || shift.shiftDate}</td>
                      <td>{shift.endTime}</td>
                      <td>
                        <span className="shift-status">{shift.status}</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => handleEditShift(shift)}
                        >
                          Edit
                        </button>

                        <button
                          type="button"
                          className="shift-delete-btn"
                          onClick={() => handleDeleteShift(shift.id)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Pagination */}
            <div className="shift-pagination">
              <span>
                Showing{" "}
                {filteredShifts.length === 0 ? 0 : indexOfFirstShift + 1}
                {" - "}
                {Math.min(indexOfLastShift, filteredShifts.length)}
                {" of "}
                {filteredShifts.length} shifts
              </span>

              <div className="pagination-buttons">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((page) => page - 1)}
                >
                  Previous
                </button>

                <span>
                  Page {currentPage} of {Math.max(totalPages, 1)}
                </span>

                <button
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((page) => page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default ShiftManagement;
