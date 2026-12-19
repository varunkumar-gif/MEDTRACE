import logging
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

logger = logging.getLogger("medtrace.auth")

from ..database import get_db
from ..models import DoctorProfile, PatientProfile, User
from ..schemas import AuthResponse, LoginRequest, RegisterRequest, UserOut
from ..security import create_access_token, get_current_user, hash_password, log_audit, verify_password
from ..serializers import serialize_user

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthResponse, status_code=201)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=payload.role,
        is_active=True,
    )
    db.add(user)
    db.flush()

    if payload.role == "patient":
        db.add(
            PatientProfile(
                user_id=user.id,
                date_of_birth=payload.date_of_birth,
                sex=payload.sex,
                blood_group=payload.blood_group,
                phone=payload.phone,
                location=payload.location,
            )
        )
    elif payload.role == "doctor":
        if not payload.specialization or not payload.location:
            raise HTTPException(
                status_code=400,
                detail="Doctors must provide both specialization and location.",
            )
        db.add(
            DoctorProfile(
                user_id=user.id,
                specialization=payload.specialization.strip(),
                location=payload.location.strip(),
                clinic_name=payload.clinic_name,
                license_reference=payload.license_reference,
                bio=payload.bio,
                years_experience=payload.years_experience,
                consultation_fee_label=payload.consultation_fee_label,
                accepts_new_patients=True,
                verification_status="Pending (post-hackathon)",
            )
        )

    log_audit(db, user.id, "user.register", "user", user.id, metadata={"role": user.role})
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.role)
    return AuthResponse(access_token=token, user=serialize_user(user))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    try:
        user = db.query(User).filter(User.email == email).first()
    except SQLAlchemyError as exc:
        logger.error("Database error during login (%s).", type(exc).__name__)
        raise HTTPException(
            status_code=503,
            detail="Authentication database is temporarily unavailable. Please try again.",
        ) from None

    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="This account has been disabled.")

    try:
        log_audit(db, user.id, "user.login", "user", user.id)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.warning("Audit log write skipped during login (%s).", type(exc).__name__)

    token = create_access_token(user.id, user.role)
    return AuthResponse(access_token=token, user=serialize_user(user))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return serialize_user(user)
