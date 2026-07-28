from fastapi import FastAPI, APIRouter, HTTPException, Depends, Header, UploadFile, File, Form
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from supabase import create_client, Client
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
import httpx
import base64
import firebase_admin
from firebase_admin import credentials, messaging
import json

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')
# Supabase connection
supabase_url = os.environ["SUPABASE_URL"]
supabase_service_key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]

supabase: Client = create_client(
    supabase_url,
    supabase_service_key
)
# MongoDB connection - temporal durante la migración
mongo_url = os.getenv("MONGO_URL")

if mongo_url:
    client = AsyncIOMotorClient(mongo_url)
    db = client[os.environ.get("DB_NAME", "study_circle_db")]
else:
    client = None
    db = None



# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ===== FIREBASE PUSH NOTIFICATIONS =====

firebase_app = None

try:
    firebase_app = firebase_admin.get_app()
except ValueError:
    try:
        service_account = json.loads(
            os.environ["FIREBASE_SERVICE_ACCOUNT"]
        )

        cred = credentials.Certificate(service_account)

        firebase_app = firebase_admin.initialize_app(cred)

        logger.info("Firebase Admin initialized successfully")

    except Exception:
        logger.exception(
            "Firebase Admin initialization failed"
        )

# ===== MODELS =====

class User(BaseModel):
    user_id: str = Field(default_factory=lambda: f"user_{uuid.uuid4().hex[:12]}")
    email: EmailStr
    google_id: Optional[str] = None
    full_name: str
    university_code: str
    phone_number: str
    role: str = "member"  # super_admin, admin, member
    is_active: bool = True
    absences_count: int = 0
    profile_picture: Optional[str] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class UserSession(BaseModel):
    session_token: str
    user_id: str
    expires_at: datetime
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class Request(BaseModel):
    request_id: str = Field(default_factory=lambda: f"req_{uuid.uuid4().hex[:12]}")
    full_name: str
    email: EmailStr
    university_code: str
    phone_number: str
    status: str = "pending"  # pending, approved, rejected
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    decided_by: Optional[str] = None
    decided_at: Optional[datetime] = None
    rejection_reason: Optional[str] = None

class Vote(BaseModel):
    vote_id: str = Field(default_factory=lambda: f"vote_{uuid.uuid4().hex[:12]}")
    request_id: str
    user_id: str
    vote: str  # yes, no, abstention
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class Session(BaseModel):
    session_id: str = Field(default_factory=lambda: f"sess_{uuid.uuid4().hex[:12]}")
    title: str
    description: str
    location: str
    date: str
    time: str
    presenters: List[str] = []
    status: str = "scheduled"
    created_by: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class Attendance(BaseModel):
    attendance_id: str = Field(default_factory=lambda: f"att_{uuid.uuid4().hex[:12]}")
    session_id: str
    user_id: str
    present: bool
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class Material(BaseModel):
    material_id: str = Field(default_factory=lambda: f"mat_{uuid.uuid4().hex[:12]}")
    session_id: str
    filename: str
    file_data: str  # base64
    file_type: str
    file_size: int
    uploaded_by: str
    uploaded_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class Poll(BaseModel):
    poll_id: str = Field(default_factory=lambda: f"poll_{uuid.uuid4().hex[:12]}")
    title: str
    description: str
    options: List[str]
    poll_type: str = "custom"  # yes_no_abstention, custom
    created_by: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    ends_at: Optional[datetime] = None

class PollVote(BaseModel):
    poll_vote_id: str = Field(default_factory=lambda: f"pvote_{uuid.uuid4().hex[:12]}")
    poll_id: str
    user_id: str
    option_index: int
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class PresenterHistory(BaseModel):
    history_id: str = Field(default_factory=lambda: f"hist_{uuid.uuid4().hex[:12]}")
    user_id: str
    session_id: str
    presented_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class Announcement(BaseModel):
    announcement_id: str = Field(default_factory=lambda: f"ann_{uuid.uuid4().hex[:12]}")
    title: str
    content: str
    priority: str = "normal"  # normal, important, urgent
    created_by: str
    created_by_name: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

# ===== REQUEST MODELS =====

class RequestCreate(BaseModel):
    full_name: str
    email: EmailStr
    university_code: str
    phone_number: str

class RequestDecision(BaseModel):
    decision: str  # approved, rejected
    rejection_reason: Optional[str] = None

class VoteCreate(BaseModel):
    request_id: str
    vote: str  # yes, no, abstention

class SessionCreate(BaseModel):
    title: str
    description: str
    location: str
    date: str
    time: str

class AttendanceCreate(BaseModel):
    session_id: str
    attendees: List[str]  # List of user_ids who attended

class PollCreate(BaseModel):
    title: str
    description: str
    options: List[str]
    poll_type: str = "custom"
    ends_at: Optional[datetime] = None

class PollVoteCreate(BaseModel):
    poll_id: str
    option_index: int

class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    phone_number: Optional[str] = None
    profile_picture: Optional[str] = None

class AnnouncementCreate(BaseModel):
    title: str
    content: str
    priority: str = "normal"

class RegisterPushBody(BaseModel):
    user_id: Optional[str] = None
    request_id: Optional[str] = None
    platform: str
    device_token: str

class SessionUpdate(BaseModel):
    title: str
    description: str = ""
    location: str
    date: str
    time: str
    presenters: list[str] = []

# ===== AUTH HELPER =====

async def get_current_user(authorization: Optional[str] = Header(None)):
    if not authorization:
        raise HTTPException(
            status_code=401,
            detail="Not authenticated"
        )

    if not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Invalid token format"
        )

    token = authorization.replace("Bearer ", "", 1).strip()

    try:
        # Validar el token directamente con Supabase Auth
        auth_response = supabase.auth.get_user(token)
        auth_user = auth_response.user
    except Exception as error:
        logger.warning(f"Invalid Supabase auth token: {error}")
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired session"
        )

    if not auth_user or not auth_user.email:
        raise HTTPException(
            status_code=401,
            detail="Authenticated user has no email"
        )

    # Buscar al usuario aprobado en la tabla de la aplicación
    user_result = (
        supabase.table("users")
        .select("*")
        .eq("email", auth_user.email)
        .limit(1)
        .execute()
    )

    if not user_result.data:
        raise HTTPException(
            status_code=403,
            detail="User not approved. Please apply first."
        )

    user = user_result.data[0]

    if not user.get("is_active", True):
        raise HTTPException(
            status_code=403,
            detail="User is not active"
        )

    # Guardar el identificador de Supabase Auth, si todavía no existe
    if not user.get("google_id"):
        update_result = (
            supabase.table("users")
            .update({"google_id": auth_user.id})
            .eq("email", auth_user.email)
            .execute()
        )

        if update_result.data:
            user = update_result.data[0]

    return user
async def require_admin(current_user: dict = Depends(get_current_user)):
    if current_user["role"] not in ["admin", "super_admin"]:
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user

async def require_super_admin(current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "super_admin":
        raise HTTPException(status_code=403, detail="Super admin access required")
    return current_user

async def send_request_push(
    request_id: str,
    data: dict,
) -> None:
    try:
        token_result = (
            supabase.table("push_tokens")
            .select("device_token")
            .eq("request_id", request_id)
            .execute()
        )

        tokens = [
            row["device_token"]
            for row in (token_result.data or [])
            if row.get("device_token")
        ]

        if not tokens:
            logger.info(
                "No push tokens found for request %s",
                request_id,
            )
            return

        title = str(data.get("title", "ByteCode"))
        message = str(data.get("message", ""))

        notification_data = {
            key: str(value)
            for key, value in data.items()
            if value is not None
        }

        firebase_message = messaging.MulticastMessage(
            tokens=tokens,
            notification=messaging.Notification(
                title=title,
                body=message,
            ),
            data=notification_data,
            android=messaging.AndroidConfig(
                priority="high",
            ),
        )

        response = messaging.send_each_for_multicast(firebase_message)

        logger.info(
            "Request push sent. request_id=%s success=%s failure=%s",
            request_id,
            response.success_count,
            response.failure_count,
        )

        invalid_tokens = []

        for index, send_response in enumerate(response.responses):
            if send_response.success:
                continue

            error_text = str(send_response.exception).lower()

            if (
                "registration-token-not-registered" in error_text
                or "invalid-registration-token" in error_text
                or "unregistered" in error_text
            ):
                invalid_tokens.append(tokens[index])

        for invalid_token in invalid_tokens:
            (
                supabase.table("push_tokens")
                .delete()
                .eq("device_token", invalid_token)
                .execute()
            )

    except Exception as exc:
        logger.exception(
            "Failed to send request push for %s: %s",
            request_id,
            exc,
        )
# ===== PUSH NOTIFICATION HELPER =====

async def send_push(
    recipients: List[str],
    data: dict,
    idempotency_key: Optional[str] = None,
) -> None:
    """
    Envía una notificación FCM a todos los dispositivos registrados
    de los usuarios incluidos en recipients.

    recipients contiene user_id, no tokens FCM.
    idempotency_key se conserva para no cambiar las llamadas existentes.
    """

    if not recipients:
        return

    if "title" not in data or "message" not in data:
        raise ValueError("data must include title and message")

    if firebase_app is None:
        logger.warning(
            "Push notification skipped because Firebase is not initialized"
        )
        return

    # Eliminar duplicados sin alterar el orden.
    recipient_ids = list(dict.fromkeys(recipients))

    try:
        token_result = (
            supabase.table("push_tokens")
            .select("device_token")
            .in_("user_id", recipient_ids)
            .execute()
        )

        tokens = list(
            {
                row["device_token"]
                for row in (token_result.data or [])
                if row.get("device_token")
            }
        )

        if not tokens:
            logger.info(
                "No push tokens found for %s recipient(s)",
                len(recipient_ids),
            )
            return

        # FCM exige que los valores del campo data sean cadenas.
        custom_data = {
            str(key): str(value)
            for key, value in data.items()
            if key not in {"title", "message"} and value is not None
        }

        if idempotency_key:
            custom_data["idempotency_key"] = str(idempotency_key)

        invalid_tokens: List[str] = []
        success_count = 0
        failure_count = 0

        # FCM admite hasta 500 tokens por mensaje multicast.
        for start in range(0, len(tokens), 500):
            token_batch = tokens[start:start + 500]

            message = messaging.MulticastMessage(
                notification=messaging.Notification(
                    title=str(data["title"]),
                    body=str(data["message"]),
                ),
                data=custom_data,
                tokens=token_batch,
                android=messaging.AndroidConfig(
                    priority="high",
                    notification=messaging.AndroidNotification(
                        sound="default",
                        channel_id="default",
                    ),
                ),
            )

            response = messaging.send_each_for_multicast(
                message,
                app=firebase_app,
            )

            success_count += response.success_count
            failure_count += response.failure_count

            for index, send_response in enumerate(response.responses):
                if send_response.success:
                    continue

                exception = send_response.exception
                exception_name = type(exception).__name__

                logger.warning(
                    "FCM failed for a device token: %s",
                    exception,
                )

                if exception_name in {
                    "UnregisteredError",
                    "SenderIdMismatchError",
                }:
                    invalid_tokens.append(token_batch[index])

        # Eliminar tokens que FCM confirmó como obsoletos o inválidos.
        if invalid_tokens:
            (
                supabase.table("push_tokens")
                .delete()
                .in_("device_token", list(set(invalid_tokens)))
                .execute()
            )

            logger.info(
                "Removed %s invalid push token(s)",
                len(set(invalid_tokens)),
            )

        logger.info(
            "Push completed: %s successful, %s failed",
            success_count,
            failure_count,
        )

    except Exception as exc:
        # Una notificación fallida no debe bloquear la operación principal.
        logger.exception(
            "Push notification failed (non-blocking): %s",
            exc,
        )


@api_router.post("/register-push", status_code=201)
async def register_push(body: RegisterPushBody):
    if not body.user_id and not body.request_id:
        raise HTTPException(
            status_code=400,
            detail="user_id or request_id is required",
        )

    try:
        now = datetime.now(timezone.utc).isoformat()

        token_data = {
            "user_id": body.user_id,
            "request_id": body.request_id,
            "platform": body.platform,
            "device_token": body.device_token,
            "updated_at": now,
        }

        # Cuando el usuario finalmente inicia sesión, el mismo token
        # deja de estar asociado a la solicitud pendiente.
        if body.user_id:
            token_data["request_id"] = None

        (
            supabase.table("push_tokens")
            .upsert(
                token_data,
                on_conflict="device_token",
            )
            .execute()
        )

        logger.info(
            "Push token registered. user_id=%s request_id=%s platform=%s",
            body.user_id,
            body.request_id,
            body.platform,
        )

        return {"status": "registered"}

    except Exception as exc:
        logger.exception("Push registration failed: %s", exc)
        raise HTTPException(
            status_code=500,
            detail="Failed to register push token",
        )
# ===== AUTH ENDPOINTS =====

@api_router.get("/auth/me")
async def get_me(current_user: dict = Depends(get_current_user)):
    return current_user


@api_router.post("/auth/logout")
async def logout():
    return {"status": "logged out"}

## ===== REQUEST ENDPOINTS =====
@api_router.post("/requests", status_code=201)
async def create_request(req: RequestCreate):
    # Comprobar si ya existe una solicitud con el mismo correo
    email_result = (
        supabase.table("requests")
        .select("request_id")
        .eq("email", str(req.email))
        .limit(1)
        .execute()
    )

    # Comprobar si ya existe una solicitud con el mismo código
    code_result = (
        supabase.table("requests")
        .select("request_id")
        .eq("university_code", req.university_code)
        .limit(1)
        .execute()
    )

    if email_result.data or code_result.data:
        raise HTTPException(
            status_code=400,
            detail="Request already exists with this email or university code"
        )

    # Comprobar si la persona ya es usuaria
    user_email_result = (
        supabase.table("users")
        .select("user_id")
        .eq("email", str(req.email))
        .limit(1)
        .execute()
    )

    user_code_result = (
        supabase.table("users")
        .select("user_id")
        .eq("university_code", req.university_code)
        .limit(1)
        .execute()
    )

    if user_email_result.data or user_code_result.data:
        raise HTTPException(
            status_code=400,
            detail="User already exists"
        )

    request_obj = Request(**req.model_dump())

    supabase.table("requests").insert(
        request_obj.model_dump(mode="json")
    ).execute()

    return request_obj

@api_router.post("/requests/{request_id}/decide")
async def decide_request(
    request_id: str,
    decision: RequestDecision,
    current_user: dict = Depends(require_admin),
):
    request_result = (
        supabase.table("requests")
        .select("*")
        .eq("request_id", request_id)
        .limit(1)
        .execute()
    )

    if not request_result.data:
        raise HTTPException(
            status_code=404,
            detail="Request not found",
        )

    request = request_result.data[0]

    if request["status"] != "pending":
        raise HTTPException(
            status_code=400,
            detail="Request already decided",
        )

    if decision.decision not in ["approved", "rejected"]:
        raise HTTPException(
            status_code=400,
            detail="Invalid decision",
        )

    if (
        decision.decision == "rejected"
        and not decision.rejection_reason
    ):
        raise HTTPException(
            status_code=400,
            detail="Rejection reason is required",
        )

    update_data = {
        "status": decision.decision,
        "decided_by": current_user["user_id"],
        "decided_at": datetime.now(timezone.utc).isoformat(),
        "rejection_reason": (
            decision.rejection_reason
            if decision.decision == "rejected"
            else None
        ),
    }

    supabase.table("requests").update(
        update_data
    ).eq(
        "request_id",
        request_id,
    ).execute()

    if decision.decision == "approved":
        user = User(
            email=request["email"],
            full_name=request["full_name"],
            university_code=request["university_code"],
            phone_number=request["phone_number"],
            role="member",
        )

        supabase.table("users").insert(
            user.model_dump(mode="json")
        ).execute()

        try:
            await send_request_push(
                request_id=request_id,
                data={
                    "title": "¡Solicitud aprobada! 🎉",
                    "message": (
                        "Tu solicitud ha sido aprobada. "
                        "Ya puedes iniciar sesión en ByteCode."
                    ),
                    "status": "approved",
                    "request_id": request_id,
                    "action_url": "/login",
                },
            )
        except Exception as exc:
            logger.warning(
                "Failed to send approval notification "
                "for request %s: %s",
                request_id,
                exc,
            )

        logger.info(
            "Request %s approved. User %s created.",
            request_id,
            user.user_id,
        )

    else:
        rejection_message = (
            "Tu solicitud para ingresar a ByteCode fue rechazada."
        )

        if decision.rejection_reason:
            rejection_message += (
                f" Motivo: {decision.rejection_reason}"
            )

        try:
            await send_request_push(
                request_id=request_id,
                data={
                    "title": "Solicitud rechazada",
                    "message": rejection_message,
                    "status": "rejected",
                    "request_id": request_id,
                    "action_url": "/",
                },
            )
        except Exception as exc:
            logger.warning(
                "Failed to send rejection notification "
                "for request %s: %s",
                request_id,
                exc,
            )

        logger.info(
            "Request %s rejected. Reason: %s",
            request_id,
            decision.rejection_reason,
        )

    return {
        "status": "success",
        "decision": decision.decision,
        "request_id": request_id,
    }


@api_router.get("/requests")
async def get_requests(current_user: dict = Depends(require_admin)):
    result = (
        supabase.table("requests")
        .select("*")
        .order("created_at", desc=True)
        .limit(1000)
        .execute()
    )

    requests = result.data or []

    # Obtener los votos de cada solicitud pendiente
    for req in requests:
        if req["status"] == "pending":
            votes_result = (
                supabase.table("votes")
                .select("*")
                .eq("request_id", req["request_id"])
                .limit(1000)
                .execute()
            )

            votes = votes_result.data or []

            req["vote_counts"] = {
                "yes": len([v for v in votes if v["vote"] == "yes"]),
                "no": len([v for v in votes if v["vote"] == "no"]),
                "abstention": len([
                    v for v in votes
                    if v["vote"] == "abstention"
                ])
            }

            req["total_votes"] = len(votes)

    return requests




# ===== VOTE ENDPOINTS =====

@api_router.post("/votes")
async def create_vote(
    vote: VoteCreate,
    current_user: dict = Depends(get_current_user)
):
    request_result = (
        supabase.table("requests")
        .select("*")
        .eq("request_id", vote.request_id)
        .limit(1)
        .execute()
    )

    if not request_result.data:
        raise HTTPException(
            status_code=404,
            detail="Request not found"
        )

    request = request_result.data[0]

    if request["status"] != "pending":
        raise HTTPException(
            status_code=400,
            detail="Request is not pending"
        )

    if vote.vote not in ["yes", "no", "abstention"]:
        raise HTTPException(
            status_code=400,
            detail="Invalid vote"
        )

    existing_result = (
        supabase.table("votes")
        .select("*")
        .eq("request_id", vote.request_id)
        .eq("user_id", current_user["user_id"])
        .limit(1)
        .execute()
    )

    if existing_result.data:
        supabase.table("votes").update({
            "vote": vote.vote
        }).eq(
            "request_id", vote.request_id
        ).eq(
            "user_id", current_user["user_id"]
        ).execute()

        return {"status": "updated"}

    vote_obj = Vote(
        request_id=vote.request_id,
        user_id=current_user["user_id"],
        vote=vote.vote
    )

    supabase.table("votes").insert(
        vote_obj.model_dump(mode="json")
    ).execute()

    return {"status": "created"}


@api_router.get("/votes/request/{request_id}")
async def get_request_votes(
    request_id: str,
    current_user: dict = Depends(get_current_user)
):
    votes_result = (
        supabase.table("votes")
        .select("*")
        .eq("request_id", request_id)
        .limit(1000)
        .execute()
    )

    votes = votes_result.data or []

    for vote_item in votes:
        user_result = (
            supabase.table("users")
            .select("full_name")
            .eq("user_id", vote_item["user_id"])
            .limit(1)
            .execute()
        )

        if user_result.data:
            vote_item["voter_name"] = (
                user_result.data[0]["full_name"]
            )

    return votes
# ===== SESSION ENDPOINTS =====

@api_router.post("/sessions", status_code=201)
async def create_study_session(
    session: SessionCreate,
    current_user: dict = Depends(require_admin)
):
    # Obtener miembros activos
    members_result = (
        supabase.table("users")
        .select("user_id")
        .eq("role", "member")
        .eq("is_active", True)
        .limit(1000)
        .execute()
    )

    members = members_result.data or []
    member_ids = [member["user_id"] for member in members]

    # Obtener historial de expositores
    history_result = (
        supabase.table("presenter_history")
        .select("user_id")
        .limit(10000)
        .execute()
    )

    history = history_result.data or []

    presentation_counts = {}

    for history_item in history:
        user_id = history_item["user_id"]
        presentation_counts[user_id] = (
            presentation_counts.get(user_id, 0) + 1
        )

    # Ordenar desde quienes menos expusieron
    sorted_members = sorted(
        member_ids,
        key=lambda user_id: presentation_counts.get(user_id, 0)
    )

    # Mantener la selección original de hasta 3 expositores
    num_presenters = min(3, len(sorted_members))

    if num_presenters < 2 and len(sorted_members) >= 2:
        num_presenters = 2

    selected_presenters = sorted_members[:num_presenters]

    session_obj = Session(
        **session.model_dump(),
        presenters=selected_presenters,
        created_by=current_user["user_id"]
    )

    supabase.table("sessions").insert(
        session_obj.model_dump(mode="json")
    ).execute()

    # Guardar el historial de los expositores seleccionados
    for presenter_id in selected_presenters:
        history_obj = PresenterHistory(
            user_id=presenter_id,
            session_id=session_obj.session_id
        )

        supabase.table("presenter_history").insert(
            history_obj.model_dump(mode="json")
        ).execute()

    try:
        await send_push(
            recipients=selected_presenters,
            data={
                "title": "Nueva Sesión Programada",
                "message": (
                    f"Has sido asignado como expositor para: "
                    f"{session.title}"
                ),
                "action_url": (
                    f"/session/{session_obj.session_id}"
                )
            }
        )
    except Exception as error:
        logger.warning(
            f"Failed to send session notification: {error}"
        )

    return session_obj


@api_router.get("/sessions")
async def get_sessions(
    current_user: dict = Depends(get_current_user)
):
    sessions_result = (
        supabase.table("sessions")
        .select("*")
        .order("created_at", desc=True)
        .limit(1000)
        .execute()
    )

    sessions = sessions_result.data or []

    # Leer todos los usuarios una sola vez
    users_result = (
        supabase.table("users")
        .select("user_id, full_name")
        .limit(1000)
        .execute()
    )

    user_names = {
        user["user_id"]: user["full_name"]
        for user in (users_result.data or [])
    }

    for session_item in sessions:
        session_item["presenter_names"] = [
            user_names[presenter_id]
            for presenter_id in session_item.get("presenters", [])
            if presenter_id in user_names
        ]

    return sessions

@api_router.put("/sessions/{session_id}")
async def update_session(
    session_id: str,
    session_data: SessionUpdate,
    current_user: dict = Depends(get_current_user),
):
    require_admin(current_user)

    response = (
        supabase.table("sessions")
        .select("*")
        .eq("session_id", session_id)
        .single()
        .execute()
    )

    session = response.data

    if not session:
        raise HTTPException(
            status_code=404,
            detail="Sesión no encontrada"
        )

    updated_data = {
        "title": session_data.title,
        "description": session_data.description,
        "location": session_data.location,
        "date": session_data.date,
        "time": session_data.time,
        "presenters": session_data.presenters,
    }

    result = (
        supabase.table("sessions")
        .update(updated_data)
        .eq("session_id", session_id)
        .execute()
    )

    return result.data[0] if result.data else updated_data

@api_router.delete("/sessions/{session_id}")
async def delete_session(
    session_id: str,
    current_user: dict = Depends(get_current_user),
):
    require_admin(current_user)

    response = (
        supabase.table("sessions")
        .select("*")
        .eq("session_id", session_id)
        .single()
        .execute()
    )

    session = response.data

    if not session:
        raise HTTPException(
            status_code=404,
            detail="Sesión no encontrada"
        )

    (
        supabase.table("sessions")
        .delete()
        .eq("session_id", session_id)
        .execute()
    )

    return {
        "status": "deleted",
        "session_id": session_id
    }

@api_router.get("/sessions/{session_id}")
async def get_session(
    session_id: str,
    current_user: dict = Depends(get_current_user)
):
    session_result = (
        supabase.table("sessions")
        .select("*")
        .eq("session_id", session_id)
        .limit(1)
        .execute()
    )

    if not session_result.data:
        raise HTTPException(
            status_code=404,
            detail="Session not found"
        )

    session_item = session_result.data[0]

    presenter_ids = session_item.get("presenters", [])

    if presenter_ids:
        users_result = (
            supabase.table("users")
            .select("user_id, full_name")
            .in_("user_id", presenter_ids)
            .execute()
        )

        user_names = {
            user["user_id"]: user["full_name"]
            for user in (users_result.data or [])
        }

        session_item["presenter_names"] = [
            user_names[presenter_id]
            for presenter_id in presenter_ids
            if presenter_id in user_names
        ]
    else:
        session_item["presenter_names"] = []

    materials_result = (
        supabase.table("materials")
        .select("*")
        .eq("session_id", session_id)
        .limit(1000)
        .execute()
    )

    session_item["materials"] = materials_result.data or []

    return session_item

@api_router.post("/sessions/{session_id}/cancel")
async def cancel_session(
    session_id: str,
    current_user: dict = Depends(require_admin)
):
    session_result = (
        supabase.table("sessions")
        .select("session_id, status")
        .eq("session_id", session_id)
        .limit(1)
        .execute()
    )

    if not session_result.data:
        raise HTTPException(
            status_code=404,
            detail="Session not found"
        )

    session = session_result.data[0]

    if session.get("status") == "cancelled":
        raise HTTPException(
            status_code=400,
            detail="La sesión ya está cancelada"
        )

    supabase.table("sessions").update(
        {
            "status": "cancelled"
        }
    ).eq(
        "session_id",
        session_id
    ).execute()

    return {
        "status": "cancelled",
        "session_id": session_id
    }
@api_router.post("/sessions/{session_id}/complete")
async def complete_session(
    session_id: str,
    current_user: dict = Depends(get_current_user)
):
    require_admin(current_user)

    response = (
        supabase.table("sessions")
        .select("*")
        .eq("session_id", session_id)
        .single()
        .execute()
    )

    session = response.data

    if not session:
        raise HTTPException(
            status_code=404,
            detail="Sesión no encontrada"
        )

    if session.get("status") == "cancelled":
        raise HTTPException(
            status_code=400,
            detail="No se puede completar una sesión cancelada"
        )

    if session.get("status") == "completed":
        raise HTTPException(
            status_code=400,
            detail="La sesión ya está completada"
        )

    (
        supabase.table("sessions")
        .update({"status": "completed"})
        .eq("session_id", session_id)
        .execute()
    )

    return {
        "status": "completed",
        "session_id": session_id
    }

# ===== ATTENDANCE ENDPOINTS =====

@api_router.post("/attendance")
async def record_attendance(
    attendance: AttendanceCreate,
    current_user: dict = Depends(require_admin)
):
    session_result = (
        supabase.table("sessions")
        .select("session_id")
        .eq("session_id", attendance.session_id)
        .limit(1)
        .execute()
    )

    if not session_result.data:
        raise HTTPException(
            status_code=404,
            detail="Session not found"
        )
    existing_attendance = (
        supabase.table("attendance")
        .select("attendance_id")
        .eq("session_id", attendance.session_id)
        .limit(1)
        .execute()
    )

    if existing_attendance.data:
        raise HTTPException(
            status_code=409,
            detail="La asistencia de esta sesión ya fue registrada"
        )




    members_result = (
        supabase.table("users")
        .select("user_id, absences_count")
        .eq("role", "member")
        .eq("is_active", True)
        .limit(1000)
        .execute()
    )

    members = members_result.data or []
    print("MIEMBROS PARA ASISTENCIA:", members)
    attendees_set = set(attendance.attendees)
    expelled_users = []

    for member in members:
        member_id = member["user_id"]
        present = member_id in attendees_set

        existing_result = (
            supabase.table("attendance")
            .select("attendance_id")
            .eq("session_id", attendance.session_id)
            .eq("user_id", member_id)
            .limit(1)
            .execute()
        )

        # Conserva el comportamiento actual:
        # no vuelve a registrar una asistencia existente.
        if existing_result.data:
            continue

        attendance_obj = Attendance(
            session_id=attendance.session_id,
            user_id=member_id,
            present=present
        )

        supabase.table("attendance").insert(
            attendance_obj.model_dump(mode="json")
        ).execute()

        if not present:
            new_absence_count = (
                member.get("absences_count", 0) + 1
            )

            user_update = {
                "absences_count": new_absence_count
            }

            if new_absence_count >= 3:
                user_update["is_active"] = False
                expelled_users.append(member_id)

            (
                supabase.table("users")
                .update(user_update)
                .eq("user_id", member_id)
                .execute()
            )

            if new_absence_count >= 3:
                try:
                    await send_push(
                        recipients=[member_id],
                        data={
                            "title": "Expulsado del Círculo",
                            "message": (
                                "Has sido expulsado por acumular "
                                "3 faltas."
                            )
                        }
                    )
                except Exception as error:
                    logger.warning(
                        "Failed to send expulsion "
                        f"notification: {error}"
                    )

    return {
        "status": "success",
        "expelled_users": expelled_users
    }


@api_router.get("/attendance/session/{session_id}")
async def get_session_attendance(
    session_id: str,
    current_user: dict = Depends(get_current_user)
):
    attendance_result = (
        supabase.table("attendance")
        .select("*")
        .eq("session_id", session_id)
        .limit(1000)
        .execute()
    )

    attendance_records = attendance_result.data or []

    user_ids = list({
        record["user_id"]
        for record in attendance_records
    })

    user_names = {}

    if user_ids:
        users_result = (
            supabase.table("users")
            .select("user_id, full_name")
            .in_("user_id", user_ids)
            .execute()
        )

        user_names = {
            user["user_id"]: user["full_name"]
            for user in (users_result.data or [])
        }

    for attendance_item in attendance_records:
        user_id = attendance_item["user_id"]

        if user_id in user_names:
            attendance_item["user_name"] = user_names[user_id]

    return attendance_records

# ===== MATERIAL ENDPOINTS =====

class MaterialUpload(BaseModel):
    session_id: str
    filename: str
    file_data: str
    file_type: str
    file_size: int


@api_router.post("/materials/upload-base64", status_code=201)
async def upload_material_base64(
    body: MaterialUpload,
    current_user: dict = Depends(require_admin)
):
    # Comprobar que la sesión exista
    session_result = (
        supabase.table("sessions")
        .select("session_id")
        .eq("session_id", body.session_id)
        .limit(1)
        .execute()
    )

    if not session_result.data:
        raise HTTPException(
            status_code=404,
            detail="Session not found"
        )

    # Límite de 25 MB
    if body.file_size > 25 * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail="File size exceeds 25 MB limit"
        )

    material = Material(
        session_id=body.session_id,
        filename=body.filename,
        file_data=body.file_data,
        file_type=body.file_type,
        file_size=body.file_size,
        uploaded_by=current_user["user_id"]
    )

    supabase.table("materials").insert(
        material.model_dump(mode="json")
    ).execute()

    return {
        "status": "success",
        "material_id": material.material_id
    }


@api_router.post("/materials", status_code=201)
async def upload_material(
    session_id: str = Form(...),
    file: UploadFile = File(...),
    current_user: dict = Depends(require_admin)
):
    # Comprobar que la sesión exista
    session_result = (
        supabase.table("sessions")
        .select("session_id")
        .eq("session_id", session_id)
        .limit(1)
        .execute()
    )

    if not session_result.data:
        raise HTTPException(
            status_code=404,
            detail="Session not found"
        )

    file_content = await file.read()
    file_size = len(file_content)

    # Límite de 25 MB
    if file_size > 25 * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail="File size exceeds 25 MB limit"
        )

    file_base64 = base64.b64encode(
        file_content
    ).decode("utf-8")

    material = Material(
        session_id=session_id,
        filename=file.filename,
        file_data=file_base64,
        file_type=file.content_type,
        file_size=file_size,
        uploaded_by=current_user["user_id"]
    )

    supabase.table("materials").insert(
        material.model_dump(mode="json")
    ).execute()

    return {
        "status": "success",
        "material_id": material.material_id
    }


@api_router.get("/materials/session/{session_id}")
async def get_session_materials(
    session_id: str,
    current_user: dict = Depends(get_current_user)
):
    # No devolver el Base64 en la lista para evitar respuestas enormes
    materials_result = (
        supabase.table("materials")
        .select(
            "material_id, session_id, filename, "
            "file_type, file_size, uploaded_by, uploaded_at"
        )
        .eq("session_id", session_id)
        .order("uploaded_at", desc=True)
        .limit(1000)
        .execute()
    )

    return materials_result.data or []


@api_router.get("/materials/{material_id}")
async def get_material(
    material_id: str,
    current_user: dict = Depends(get_current_user)
):
    material_result = (
        supabase.table("materials")
        .select("*")
        .eq("material_id", material_id)
        .limit(1)
        .execute()
    )

    if not material_result.data:
        raise HTTPException(
            status_code=404,
            detail="Material not found"
        )

    return material_result.data[0]


# ===== POLL ENDPOINTS =====

@api_router.post("/polls", status_code=201)
async def create_poll(
    poll: PollCreate,
    current_user: dict = Depends(require_admin)
):
    poll_obj = Poll(
        **poll.model_dump(),
        created_by=current_user["user_id"]
    )

    supabase.table("polls").insert(
        poll_obj.model_dump(mode="json")
    ).execute()

    # Notificar a los miembros activos
    try:
        members_result = (
            supabase.table("users")
            .select("user_id")
            .eq("role", "member")
            .eq("is_active", True)
            .limit(1000)
            .execute()
        )

        member_ids = [
            member["user_id"]
            for member in (members_result.data or [])
        ]

        await send_push(
            recipients=member_ids,
            data={
                "title": "Nueva Votación",
                "message": poll.title,
                "action_url": "/polls"
            }
        )
    except Exception as error:
        logger.warning(
            f"Failed to send poll notification: {error}"
        )

    return poll_obj


@api_router.get("/polls")
async def get_polls(
    current_user: dict = Depends(get_current_user)
):
    polls_result = (
        supabase.table("polls")
        .select("*")
        .order("created_at", desc=True)
        .limit(1000)
        .execute()
    )

    polls = polls_result.data or []

    for poll_item in polls:
        votes_result = (
            supabase.table("poll_votes")
            .select("*")
            .eq("poll_id", poll_item["poll_id"])
            .limit(1000)
            .execute()
        )

        votes = votes_result.data or []

        vote_counts = [0] * len(poll_item["options"])

        for vote_item in votes:
            option_index = vote_item["option_index"]

            if 0 <= option_index < len(vote_counts):
                vote_counts[option_index] += 1

        poll_item["vote_counts"] = vote_counts
        poll_item["total_votes"] = len(votes)

        user_vote_result = (
            supabase.table("poll_votes")
            .select("option_index")
            .eq("poll_id", poll_item["poll_id"])
            .eq("user_id", current_user["user_id"])
            .limit(1)
            .execute()
        )

        poll_item["user_voted"] = bool(
            user_vote_result.data
        )

        if user_vote_result.data:
            poll_item["user_vote_option"] = (
                user_vote_result.data[0]["option_index"]
            )

    return polls

@api_router.post("/polls/{poll_id}/close")
async def close_poll(
    poll_id: str,
    current_user: dict = Depends(require_admin)
):
    poll_result = (
        supabase.table("polls")
        .select("*")
        .eq("poll_id", poll_id)
        .limit(1)
        .execute()
    )

    if not poll_result.data:
        raise HTTPException(
            status_code=404,
            detail="Votación no encontrada"
        )

    poll = poll_result.data[0]

    if poll.get("ends_at"):
        ends_at = poll["ends_at"]

        if isinstance(ends_at, str):
            ends_at_datetime = datetime.fromisoformat(
                ends_at.replace("Z", "+00:00")
            )
        else:
            ends_at_datetime = ends_at

        if ends_at_datetime <= datetime.now(timezone.utc):
            raise HTTPException(
                status_code=400,
                detail="La votación ya está cerrada"
            )

    closed_at = datetime.now(timezone.utc)

    update_result = (
        supabase.table("polls")
        .update({
            "ends_at": closed_at.isoformat()
        })
        .eq("poll_id", poll_id)
        .execute()
    )

    if not update_result.data:
        raise HTTPException(
            status_code=500,
            detail="No se pudo cerrar la votación"
        )

    return {
        "status": "closed",
        "poll_id": poll_id,
        "ends_at": closed_at.isoformat()
    }
@api_router.post("/poll-votes")
async def create_poll_vote(
    vote: PollVoteCreate,
    current_user: dict = Depends(get_current_user)
):
    poll_result = (
        supabase.table("polls")
        .select("*")
        .eq("poll_id", vote.poll_id)
        .limit(1)
        .execute()
    )

    if not poll_result.data:
        raise HTTPException(
            status_code=404,
            detail="Poll not found"
        )

    poll = poll_result.data[0]
        # Impedir votos después del cierre
    ends_at = poll.get("ends_at")

    if ends_at:
        if isinstance(ends_at, str):
            ends_at_datetime = datetime.fromisoformat(
                ends_at.replace("Z", "+00:00")
            )
        else:
            ends_at_datetime = ends_at

        if ends_at_datetime <= datetime.now(timezone.utc):
            raise HTTPException(
                status_code=400,
                detail="La votación está cerrada"
            )

    if vote.option_index < 0 or vote.option_index >= len(
        poll["options"]
    ):
        raise HTTPException(
            status_code=400,
            detail="Invalid poll option"
        )

    existing_result = (
        supabase.table("poll_votes")
        .select("poll_vote_id")
        .eq("poll_id", vote.poll_id)
        .eq("user_id", current_user["user_id"])
        .limit(1)
        .execute()
    )

    if existing_result.data:
        (
            supabase.table("poll_votes")
            .update({
                "option_index": vote.option_index
            })
            .eq("poll_id", vote.poll_id)
            .eq("user_id", current_user["user_id"])
            .execute()
        )

        return {"status": "updated"}

    vote_obj = PollVote(
        poll_id=vote.poll_id,
        user_id=current_user["user_id"],
        option_index=vote.option_index
    )

    supabase.table("poll_votes").insert(
        vote_obj.model_dump(mode="json")
    ).execute()

    return {"status": "created"}

# ===== MEMBER ENDPOINTS =====

@api_router.get("/members")
async def get_members(
    current_user: dict = Depends(get_current_user)
):
    result = (
        supabase.table("users")
        .select("*")
        .in_("role", ["member", "admin"])
        .limit(1000)
        .execute()
    )

    return result.data or []


@api_router.post("/members/{user_id}/promote")
async def promote_to_admin(
    user_id: str,
    current_user: dict = Depends(require_admin)
):
    user_result = (
        supabase.table("users")
        .select("*")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )

    if not user_result.data:
        raise HTTPException(
            status_code=404,
            detail="User not found"
        )

    user = user_result.data[0]

    if user["role"] == "admin":
        raise HTTPException(
            status_code=400,
            detail="User is already an admin"
        )

    if user["role"] == "super_admin":
        raise HTTPException(
            status_code=400,
            detail="User is already super admin"
        )

    (
        supabase.table("users")
        .update({"role": "admin"})
        .eq("user_id", user_id)
        .execute()
    )

    return {"status": "success"}


@api_router.post("/members/{user_id}/demote")
async def demote_from_admin(
    user_id: str,
    current_user: dict = Depends(require_super_admin)
):
    user_result = (
        supabase.table("users")
        .select("*")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )

    if not user_result.data:
        raise HTTPException(
            status_code=404,
            detail="User not found"
        )

    user = user_result.data[0]

    if user["role"] == "super_admin":
        raise HTTPException(
            status_code=400,
            detail="Cannot demote super admin"
        )

    if user["role"] != "admin":
        raise HTTPException(
            status_code=400,
            detail="User is not an admin"
        )

    (
        supabase.table("users")
        .update({"role": "member"})
        .eq("user_id", user_id)
        .execute()
    )

    return {"status": "success"}


@api_router.post("/members/{user_id}/expel")
async def expel_member(
    user_id: str,
    current_user: dict = Depends(require_admin)
):
    user_result = (
        supabase.table("users")
        .select("*")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )

    if not user_result.data:
        raise HTTPException(
            status_code=404,
            detail="User not found"
        )

    user = user_result.data[0]

    if user["role"] in ["admin", "super_admin"]:
        raise HTTPException(
            status_code=400,
            detail="Cannot expel admin"
        )

    (
        supabase.table("users")
        .update({"is_active": False})
        .eq("user_id", user_id)
        .execute()
    )

    try:
        await send_push(
            recipients=[user_id],
            data={
                "title": "Expulsado del Círculo",
                "message": (
                    "Has sido expulsado del círculo de estudios "
                    "por un administrador."
                )
            }
        )
    except Exception as error:
        logger.warning(
            f"Failed to send expulsion notification: {error}"
        )

    return {"status": "success"}


# ===== ANNOUNCEMENT ENDPOINTS =====

@api_router.post("/announcements", status_code=201)
async def create_announcement(
    announcement: AnnouncementCreate,
    current_user: dict = Depends(require_admin)
):
    if announcement.priority not in [
        "normal",
        "important",
        "urgent"
    ]:
        raise HTTPException(
            status_code=400,
            detail="Invalid priority"
        )

    announcement_obj = Announcement(
        title=announcement.title,
        content=announcement.content,
        priority=announcement.priority,
        created_by=current_user["user_id"],
        created_by_name=current_user["full_name"]
    )

    supabase.table("announcements").insert(
        announcement_obj.model_dump(mode="json")
    ).execute()

    try:
        members_result = (
            supabase.table("users")
            .select("user_id")
            .eq("is_active", True)
            .limit(1000)
            .execute()
        )

        member_ids = [
            member["user_id"]
            for member in (members_result.data or [])
            if member["user_id"] != current_user["user_id"]
        ]

        priority_emoji = {
            "normal": "📢",
            "important": "⚠️",
            "urgent": "🚨"
        }[announcement.priority]

        await send_push(
            recipients=member_ids,
            data={
                "title": (
                    f"{priority_emoji} Nuevo Comunicado"
                ),
                "message": announcement.title,
                "action_url": "/announcements"
            }
        )
    except Exception as error:
        logger.warning(
            "Failed to send announcement "
            f"notification: {error}"
        )

    return announcement_obj


@api_router.get("/announcements")
async def get_announcements(
    current_user: dict = Depends(get_current_user)
):
    result = (
        supabase.table("announcements")
        .select("*")
        .order("created_at", desc=True)
        .limit(1000)
        .execute()
    )

    return result.data or []


@api_router.delete("/announcements/{announcement_id}")
async def delete_announcement(
    announcement_id: str,
    current_user: dict = Depends(require_admin)
):
    existing_result = (
        supabase.table("announcements")
        .select("announcement_id")
        .eq("announcement_id", announcement_id)
        .limit(1)
        .execute()
    )

    if not existing_result.data:
        raise HTTPException(
            status_code=404,
            detail="Announcement not found"
        )

    (
        supabase.table("announcements")
        .delete()
        .eq("announcement_id", announcement_id)
        .execute()
    )

    return {"status": "success"}


# ===== PROFILE ENDPOINTS =====

@api_router.put("/profile")
async def update_profile(
    update: UserUpdate,
    current_user: dict = Depends(get_current_user)
):
    update_data = {
        key: value
        for key, value in update.model_dump().items()
        if value is not None
    }

    if update_data:
        (
            supabase.table("users")
            .update(update_data)
            .eq("user_id", current_user["user_id"])
            .execute()
        )

    user_result = (
        supabase.table("users")
        .select("*")
        .eq("user_id", current_user["user_id"])
        .limit(1)
        .execute()
    )

    if not user_result.data:
        raise HTTPException(
            status_code=404,
            detail="User not found"
        )

    return user_result.data[0]


# ===== INITIALIZATION =====

@app.on_event("startup")
async def startup_db():
    # Los índices ya fueron creados mediante schema.sql.

    super_admin_result = (
        supabase.table("users")
        .select("*")
        .eq("role", "super_admin")
        .limit(1)
        .execute()
    )

    if not super_admin_result.data:
        super_admin = User(
            email="gesh150109@gmail.com",
            full_name="Gabriel Shahuano",
            university_code="SUPER001",
            phone_number="0000000000",
            role="super_admin"
        )

        supabase.table("users").insert(
            super_admin.model_dump(mode="json")
        ).execute()

        logger.info(
            "Super admin created: Gabriel Shahuano"
        )
# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=False,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    if client:
        client.close()
