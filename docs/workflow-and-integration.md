# Real-world workflow and ADT integration

## The workflow modelled

1. **Discharge order** is written (usually during morning rounds). Barriers start: pharmacy meds-to-beds, physician sign-off, labs/imaging, patient education, insurance/paperwork, SNF acceptance, family/transport pickup.
2. When all barriers clear the patient is **ready**; transport is arranged; the patient **leaves**.
3. Bed management notifies **EVS**; the bed is dirty → **cleaning** → **ready**.
4. Bed management **assigns** the clean bed to a waiting request (ED boarder, OR, transfer); the patient **arrives**.

Turnover = patient left → next patient arrived. Every wait in that chain is a lever: earlier orders, parallel barrier work, pre-booked transport, EVS dispatch prioritised by who is waiting.

## Mapping to HL7 v2 ADT

| Simulated event                  | HL7 v2 message                                               | Notes                                                           |
| -------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------- |
| Admission / bed assigned         | `ADT^A01`, `ADT^A02` (transfer)                              | `PV1-3` assigned location, `PV1-44` admit time                  |
| Pending discharge (order)        | `ADT^A16`                                                    | Discharge-pending; start the barrier clock                      |
| Cancel pending discharge         | `ADT^A25`                                                    |                                                                 |
| Patient left                     | `ADT^A03`                                                    | `PV1-45` discharge time: drives _Patient left_ and the EVS task |
| Bed status (clean/dirty/blocked) | `ADT^A20` (bed status update) or the EVS/housekeeping system | Often not in ADT; use a housekeeping or RTLS feed               |

## Mapping to FHIR (R4)

- `Encounter` (`status`, `period`, `location`, `hospitalization.dischargeDisposition`) for admit/discharge times.
- `Location` (`physicalType = bd`, `operationalStatus`: Occupied / Unoccupied / Housekeeping / Contaminated / Closed) for bed state.
- `ServiceRequest` / `Task` for barriers (pharmacy, transport, education) and for EVS cleaning tasks.
- Subscriptions (R4B/R5 topic-based) on `Encounter` and `Location` replace polling.

## Suggested architecture

`HL7/FHIR feeds → integration engine (Mirth, Rhapsody, Azure Health Data Services) → event stream → bed-state projector → API/WebSocket → this UI`.
The simulation already exposes the right seam: `tick()` produces an immutable `SimState`; a production build replaces it with a projector that folds ADT events into the same `Bed`, `DischargeCase`, `CleaningTask` and `BedRequest` shapes. The metrics, forecast and UI layers need no change.

## Production concerns

- **PHI**: the demo stores initials only. In production, minimise to initials + a surrogate encounter id, audit all access, and use role-based views.
- **Idempotency/ordering**: ADT feeds duplicate and reorder; key on message control id and encounter id.
- **Validation**: backtest the forecast against historical ADT before relying on it; treat recommendations as decision support, not orders.
- **Write-back** (assigning beds, paging EVS) needs clinical-safety review and integration with the EVS dispatch system.
