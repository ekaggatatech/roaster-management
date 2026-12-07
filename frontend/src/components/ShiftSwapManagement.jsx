import { useEffect, useState } from "react";
import "./ShiftSwapManagement.css";

function ShiftSwapManagement() {
  const [employees, setEmployees] = useState([]);
  const [requests, setRequests] = useState([]);

  // Month Filter
  const [selectedMonth, setSelectedMonth] = useState(
    new Date().toISOString().slice(0, 7),
  );

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const requestsPerPage = 5;

  const [searchTerm, setSearchTerm] = useState("");

  // Shift Swap Form State
  const [requesterEmployeeId, setRequesterEmployeeId] = useState("");
  const [targetEmployeeId, setTargetEmployeeId] = useState("");
  const [requesterShiftId, setRequesterShiftId] = useState("");
  const [targetShiftId, setTargetShiftId] = useState("");

  const [shifts, setShifts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [processingId, setProcessingId] = useState("");

  // Fetch all shift swap requests
  const fetchSwapRequests = async () => {
    try {
      setLoading(true);
      setError("");

      const response = await fetch("http://localhost:5000/api/shift-swaps");

      if (!response.ok) {
        throw new Error("Failed to fetch swap requests");
      }

      const result = await response.json();

      setRequests(result.data);
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  };

  // Fetch all employees
  const fetchEmployees = async () => {
    try {
      const response = await fetch("http://localhost:5000/api/employees");

      if (!response.ok) {
        throw new Error("Failed to fetch employees");
      }

      const result = await response.json();

      setEmployees(result);
    } catch (error) {
      console.error("Employee fetch error:", error);
    }
  };

  // Fetch all shifts
  const fetchShifts = async () => {
    try {
      const response = await fetch("http://localhost:5000/api/shifts");

      if (!response.ok) {
        throw new Error("Failed to fetch shifts");
      }

      const result = await response.json();

      setShifts(result);
    } catch (error) {
      console.error("Shift fetch error:", error);
    }
  };

  // Find employee name using employee ID
  const getEmployeeName = (employeeId) => {
    const employee = employees.find((emp) => emp.id === employeeId);

    return employee ? employee.name : "Unknown Employee";
  };

  // Filter swap requests by employee name and month
  const filteredRequests = requests.filter((request) => {
    const search = searchTerm.trim().toLowerCase();

    const requesterName = getEmployeeName(
      request.requesterEmployeeId,
    ).toLowerCase();

    const targetName = getEmployeeName(request.targetEmployeeId).toLowerCase();

    const matchesSearch =
      requesterName.includes(search) || targetName.includes(search);

    const requesterShift = shifts.find(
      (shift) => String(shift.id) === String(request.requesterShiftId),
    );

    const targetShift = shifts.find(
      (shift) => String(shift.id) === String(request.targetShiftId),
    );

    const matchesMonth =
      requesterShift?.shiftDate?.slice(0, 7) === selectedMonth ||
      targetShift?.shiftDate?.slice(0, 7) === selectedMonth;

    return matchesSearch && matchesMonth;
  });

  const totalPages = Math.ceil(filteredRequests.length / requestsPerPage);

  const indexOfLastRequest = currentPage * requestsPerPage;
  const indexOfFirstRequest = indexOfLastRequest - requestsPerPage;

  const currentRequests = filteredRequests.slice(
    indexOfFirstRequest,
    indexOfLastRequest,
  );

  // Employee Accept / Reject response
  const employeeResponse = async (request, responseType) => {
    try {
      setProcessingId(request.id);
      setError("");

      const response = await fetch(
        `http://localhost:5000/api/shift-swaps/${request.id}/employee-response`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            employeeId: request.targetEmployeeId,
            response: responseType,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message);
      }

      alert(result.message);

      // Refresh requests after employee response
      await fetchSwapRequests();
    } catch (error) {
      setError(error.message);
    } finally {
      setProcessingId("");
    }
  };

  // Manager Approve / Reject response
  const managerResponse = async (request, responseType) => {
    try {
      setProcessingId(request.id);
      setError("");

      const response = await fetch(
        `http://localhost:5000/api/shift-swaps/${request.id}/manager-response`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            response: responseType,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message);
      }

      alert(result.message);

      // Refresh requests after manager response
      await fetchSwapRequests();
    } catch (error) {
      setError(error.message);
    } finally {
      setProcessingId("");
    }
  };

  // Create Shift Swap Request
  const createSwapRequest = async () => {
    try {
      if (
        !requesterEmployeeId ||
        !targetEmployeeId ||
        !requesterShiftId ||
        !targetShiftId
      ) {
        alert("Please select all fields");
        return;
      }

      const response = await fetch("http://localhost:5000/api/shift-swaps", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          requesterEmployeeId,
          targetEmployeeId,
          requesterShiftId,
          targetShiftId,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message);
      }

      alert(result.message);

      setRequesterEmployeeId("");
      setTargetEmployeeId("");
      setRequesterShiftId("");
      setTargetShiftId("");

      await fetchSwapRequests();
    } catch (error) {
      setError(error.message);
    }
  };

  // Run APIs when component loads
  useEffect(() => {
    fetchSwapRequests();
    fetchEmployees();
    fetchShifts();
  }, []);

  return (
    <div className="swap-container">
      <h2>Shift Swap Management</h2>

      {/* Create Shift Swap Request Form */}
      <div className="swap-form">
        <h3>Create Shift Swap Request</h3>

        {/* Requester Employee */}
        <label>Requester Employee:</label>
        <select
          value={requesterEmployeeId}
          onChange={(e) => setRequesterEmployeeId(e.target.value)}
        >
          <option value="">Select Requester</option>

          {employees.map((employee) => (
            <option key={employee.id} value={employee.id}>
              {employee.name}
            </option>
          ))}
        </select>

        {/* Target Employee */}
        <label>Target Employee:</label>
        <select
          value={targetEmployeeId}
          onChange={(e) => setTargetEmployeeId(e.target.value)}
        >
          <option value="">Select Target Employee</option>

          {employees
            .filter((employee) => employee.id !== requesterEmployeeId)
            .map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name}
              </option>
            ))}
        </select>

        {/* Requester Shift */}
        <label>Requester Shift:</label>
        <select
          value={requesterShiftId}
          onChange={(e) => setRequesterShiftId(e.target.value)}
        >
          <option value="">Select Requester Shift</option>

          {shifts
            .filter((shift) => shift.employeeId === requesterEmployeeId)
            .map((shift) => (
              <option key={shift.id} value={shift.id}>
                {shift.shiftDate} ({shift.startTime} - {shift.endTime})
              </option>
            ))}
        </select>

        {/* Target Employee Shift */}
        <label>Target Employee Shift:</label>
        <select
          value={targetShiftId}
          onChange={(e) => setTargetShiftId(e.target.value)}
        >
          <option value="">Select Target Shift</option>

          {shifts
            .filter((shift) => shift.employeeId === targetEmployeeId)
            .map((shift) => (
              <option key={shift.id} value={shift.id}>
                {shift.shiftDate} ({shift.startTime} - {shift.endTime})
              </option>
            ))}
        </select>

        <button onClick={createSwapRequest}>Create Swap Request</button>
      </div>

      <button onClick={fetchSwapRequests}>Refresh Requests</button>

      <div className="swap-filter-controls">
        <div className="swap-search-box">
          <label htmlFor="swapEmployeeSearch">Search Employee:</label>

          <div className="swap-search-input">
            <input
              id="swapEmployeeSearch"
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search requester or target employee..."
            />
            <span className="search-icon">🔍</span>
          </div>
        </div>

        <div className="swap-month-filter">
          <label htmlFor="swapMonth">Filter by Month:</label>

          <input
            id="swapMonth"
            type="month"
            value={selectedMonth}
            onChange={(e) => {
              setSelectedMonth(e.target.value);
              setCurrentPage(1);
            }}
          />
        </div>
      </div>

      {loading && <p>Loading swap requests...</p>}

      {error && <p>{error}</p>}

      {!loading && !error && filteredRequests.length === 0 && (
        <p>No swap requests found.</p>
      )}

      {!loading && !error && filteredRequests.length > 0 && (
        <>
          <div className="swap-table-wrapper">
            <table className="swap-table">
              <thead>
                <tr>
                  <th>Requester</th>
                  <th>Target Employee</th>
                  <th>Employee Response</th>
                  <th>Manager Response</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {currentRequests.map((request) => (
                  <tr key={request.id}>
                    <td>{getEmployeeName(request.requesterEmployeeId)}</td>
                    <td>{getEmployeeName(request.targetEmployeeId)}</td>
                    <td>{request.employeeResponse}</td>
                    <td>{request.managerResponse}</td>
                    <td>
                      <span className="swap-status">{request.status}</span>
                    </td>
                    <td>
                      {request.employeeResponse === "Pending" &&
                        request.status === "Pending" && (
                          <>
                            <button
                              disabled={processingId === request.id}
                              onClick={() =>
                                employeeResponse(request, "Accepted")
                              }
                            >
                              Accept
                            </button>

                            <button
                              className="swap-reject-btn"
                              disabled={processingId === request.id}
                              onClick={() =>
                                employeeResponse(request, "Rejected")
                              }
                            >
                              Reject
                            </button>
                          </>
                        )}

                      {request.employeeResponse === "Accepted" &&
                        request.managerResponse === "Pending" &&
                        request.status === "Pending" && (
                          <>
                            <button
                              disabled={processingId === request.id}
                              onClick={() =>
                                managerResponse(request, "Approved")
                              }
                            >
                              Approve
                            </button>

                            <button
                              className="swap-reject-btn"
                              disabled={processingId === request.id}
                              onClick={() =>
                                managerResponse(request, "Rejected")
                              }
                            >
                              Reject
                            </button>
                          </>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="swap-pagination">
            <span>
              Showing {indexOfFirstRequest + 1} -{" "}
              {Math.min(indexOfLastRequest, filteredRequests.length)}
              {" of "}
              {filteredRequests.length} requests
            </span>

            <div>
              <button
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((prev) => prev - 1)}
              >
                Previous
              </button>

              <span>
                Page {currentPage} of {totalPages}
              </span>

              <button
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((prev) => prev + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default ShiftSwapManagement;
