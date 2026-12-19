from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Appointment, User
from ..schemas import AppointmentCreateRequest, AppointmentOut, AppointmentUpdateRequest
from ..security import get_current_user, log_audit, require_role
from ..serializers import serialize_appointment

router = APIRouter(prefix="/appointments", tags=["Appointments"])


@router.get("", response_model=List[AppointmentOut])
def list_appointments(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.role == "patient":
        rows = (
            db.query(Appointment)
            .filter(Appointment.patient_id == user.id)
            .order_by(Appointment.created_at.desc())
            .all()
        )
        return [serialize_appointment(a) for a in rows]

    if user.role == "doctor":
        rows = (
            db.query(Appointment)
            .filter(Appointment.doctor_id == user.id)
            .order_by(Appointment.created_at.desc())
            .all()
        )
        return [serialize_appointment(a) for a in rows]

    raise HTTPException(status_code=403, detail="Admin accounts do not manage personal appointments.")


@router.post("", response_model=AppointmentOut, status_code=201)
def create_appointment(
    payload: AppointmentCreateRequest,
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    doctor = db.query(User).filter(User.id == payload.doctor_id, User.role == "doctor").first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Selected doctor not found.")

    appt = Appointment(
        patient_id=user.id,
        doctor_id=doctor.id,
        requested_date=payload.requested_date.strip(),
        time_slot=payload.time_slot.strip(),
        reason=payload.reason.strip(),
        status="requested",
    )
    db.add(appt)
    db.flush()
    log_audit(
        db,
        actor_user_id=user.id,
        action="appointment.request",
        resource_type="appointment",
        resource_id=appt.id,
        patient_id=user.id,
        metadata={"doctor_id": doctor.id},
    )
    db.commit()
    db.refresh(appt)
    return serialize_appointment(appt)


@router.patch("/{appointment_id}", response_model=AppointmentOut)
def update_appointment(
    appointment_id: str,
    payload: AppointmentUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    appt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found.")

    if user.role == "patient":
        if appt.patient_id != user.id:
            raise HTTPException(status_code=403, detail="Not your appointment.")
        if payload.status != "cancelled":
            raise HTTPException(status_code=403, detail="Patients can only cancel their own requests.")
    elif user.role == "doctor":
        if appt.doctor_id != user.id:
            raise HTTPException(status_code=403, detail="Not your appointment.")
    else:
        raise HTTPException(status_code=403, detail="Admins cannot update appointment status.")

    appt.status = payload.status
    if payload.doctor_notes is not None and user.role == "doctor":
        appt.doctor_notes = payload.doctor_notes.strip() or None
    appt.updated_at = datetime.now(timezone.utc)

    log_audit(
        db,
        actor_user_id=user.id,
        action="appointment.update",
        resource_type="appointment",
        resource_id=appt.id,
        patient_id=appt.patient_id,
        metadata={"status": payload.status},
    )
    db.commit()
    db.refresh(appt)
    return serialize_appointment(appt)
