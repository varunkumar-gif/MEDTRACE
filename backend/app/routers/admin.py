from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import (
    Appointment,
    Conflict,
    DoctorPatientAccess,
    DoctorProfile,
    Document,
    User,
)
from ..schemas import (
    AdminDoctorUpdate,
    AdminUserStatusUpdate,
    DoctorDirectoryItem,
    UserOut,
)
from ..security import log_audit, require_role
from ..serializers import serialize_doctor_directory, serialize_user

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/stats")
def admin_stats(
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    return {
        "total_patients": db.query(User).filter(User.role == "patient").count(),
        "total_doctors": db.query(User).filter(User.role == "doctor").count(),
        "total_documents": db.query(Document).count(),
        "pending_conflicts": db.query(Conflict).filter(Conflict.review_status == "pending_review").count(),
        "active_consents": db.query(DoctorPatientAccess).filter(DoctorPatientAccess.status == "active").count(),
        "total_appointments": db.query(Appointment).count(),
    }


@router.get("/users", response_model=List[UserOut])
def admin_list_users(
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    users = db.query(User).order_by(User.created_at.desc()).all()
    return [serialize_user(u) for u in users]


@router.patch("/users/{user_id}/status", response_model=UserOut)
def admin_update_user_status(
    user_id: str,
    payload: AdminUserStatusUpdate,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target.role == "admin":
        raise HTTPException(status_code=400, detail="Cannot disable admin accounts.")
    target.is_active = payload.is_active
    log_audit(
        db,
        actor_user_id=admin.id,
        action="admin.user_status",
        resource_type="user",
        resource_id=target.id,
        metadata={"is_active": payload.is_active},
    )
    db.commit()
    db.refresh(target)
    return serialize_user(target)


@router.get("/doctors", response_model=List[DoctorDirectoryItem])
def admin_list_doctors(
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(User, DoctorProfile)
        .join(DoctorProfile, DoctorProfile.user_id == User.id)
        .filter(User.role == "doctor")
        .all()
    )
    return [serialize_doctor_directory(u, p) for u, p in rows]


@router.put("/doctors/{doctor_id}", response_model=DoctorDirectoryItem)
def admin_update_doctor(
    doctor_id: str,
    payload: AdminDoctorUpdate,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    doc_user = db.query(User).filter(User.id == doctor_id, User.role == "doctor").first()
    if not doc_user or not doc_user.doctor_profile:
        raise HTTPException(status_code=404, detail="Doctor profile not found.")

    profile = doc_user.doctor_profile
    if payload.specialization is not None:
        profile.specialization = payload.specialization.strip()
    if payload.location is not None:
        profile.location = payload.location.strip()
    if payload.clinic_name is not None:
        profile.clinic_name = payload.clinic_name.strip() or None
    if payload.accepts_new_patients is not None:
        profile.accepts_new_patients = payload.accepts_new_patients
    # Keep verification honest (deferred post-hackathon)
    profile.verification_status = "Pending (post-hackathon)"

    log_audit(
        db,
        actor_user_id=admin.id,
        action="admin.doctor_update",
        resource_type="doctor_profile",
        resource_id=doc_user.id,
    )
    db.commit()
    db.refresh(doc_user)
    db.refresh(profile)
    return serialize_doctor_directory(doc_user, profile)
