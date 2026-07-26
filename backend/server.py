from fastapi import FastAPI, APIRouter, HTTPException, Depends, Header, UploadFile, File, Form
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
import httpx
import base64

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ.get('DB_NAME', 'study_circle_db')]

# Push notification setup
PUSH_BASE_URL = "https://integrations.emergentagent.com"
PUSH_KEY = os.environ.get("EMERGENT_PUSH_KEY", "placeholder")

_push_client = httpx.AsyncClient(
    base_url=PUSH_BASE_URL,
    headers={"X-Push-Key": PUSH_KEY},
    timeout=10.0,
)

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
    user_id: str
    platform: str
    device_token: str

# ===== AUTH HELPER =====

async def get_current_user(authorization: Optional[str] = Header(None)):
    if not authorization:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    try:
        token = authorization.replace("Bearer ", "")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token format")
    
    # Look up session
    session = await db.user_sessions.find_one(
        {"session_token": token},
        {"_id": 0}
    )
    
    if not session:
        raise HTTPException(status_code=401, detail="Session not found")
    
    # Check expiration
    expires_at = session.get("expires_at")
    if isinstance(expires_at, datetime):
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < datetime.now(timezone.utc):
            raise HTTPException(status_code=401, detail="Session expired")
    
    # Get user
    user = await db.users.find_one(
        {"user_id": session["user_id"]},
        {"_id": 0}
    )
    
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    
    if not user.get("is_active", True):
        raise HTTPException(status_code=403, detail="User is not active")
    
    return user

async def require_admin(current_user: dict = Depends(get_current_user)):
    if current_user["role"] not in ["admin", "super_admin"]:
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user

async def require_super_admin(current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "super_admin":
        raise HTTPException(status_code=403, detail="Super admin access required")
    return current_user

# ===== PUSH NOTIFICATION HELPER =====

async def send_push(
    recipients: List[str],
    data: dict,
    idempotency_key: Optional[str] = None,
) -> None:
    if not recipients:
        return
    if len(recipients) > 100:
        raise ValueError("max 100 recipients per /trigger call")
    if "title" not in data or "message" not in data:
        raise ValueError("data must include title and message")
    
    payload = {"recipients": recipients, "data": data}
    if idempotency_key:
        payload["$idempotency_key"] = idempotency_key
    
    try:
        resp = await _push_client.post("/api/v1/push/trigger", json=payload)
        if resp.status_code == 401:
            logger.warning("EMERGENT_PUSH_KEY missing or invalid")
        elif resp.status_code >= 500:
            logger.warning("Push provider unavailable")
        else:
            resp.raise_for_status()
    except Exception as e:
        logger.warning(f"Push notification failed (non-blocking): {e}")

@api_router.post("/register-push", status_code=201)
async def register_push(body: RegisterPushBody):
    try:
        resp = await _push_client.post("/api/v1/push/users/register", json=body.model_dump())
        if resp.status_code == 401:
            raise HTTPException(500, "EMERGENT_PUSH_KEY missing or invalid")
        if resp.status_code >= 500:
            raise HTTPException(502, "Push provider unavailable")
        resp.raise_for_status()
        return {"status": "registered"}
    except httpx.HTTPError as e:
        logger.error(f"Push registration failed: {e}")
        raise HTTPException(500, "Failed to register push token")

# ===== GOOGLE AUTH ENDPOINTS =====

@api_router.post("/auth/session")
async def auth_create_session(session_id: str = Form(...)):
    # Get session data from Emergent
    async with httpx.AsyncClient() as client:
        resp = await client.get(
            "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
            headers={"X-Session-ID": session_id}
        )
        
        if resp.status_code != 200:
            raise HTTPException(status_code=400, detail="Invalid session ID")
        
        data = resp.json()
    
    email = data["email"]
    google_id = data["id"]
    name = data.get("name", email)
    
    # Check if user exists
    user = await db.users.find_one({"email": email}, {"_id": 0})
    
    if not user:
        raise HTTPException(status_code=403, detail="User not approved. Please apply first.")
    
    # Update google_id if not set
    if not user.get("google_id"):
        await db.users.update_one(
            {"email": email},
            {"$set": {"google_id": google_id}}
        )
        user["google_id"] = google_id
    
    # Create session
    session_token = data["session_token"]
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    
    user_session = UserSession(
        session_token=session_token,
        user_id=user["user_id"],
        expires_at=expires_at
    )
    
    await db.user_sessions.insert_one(user_session.model_dump())
    
    return {
        "session_token": session_token,
        "user": user
    }

@api_router.get("/auth/me")
async def get_me(current_user: dict = Depends(get_current_user)):
    return current_user

@api_router.post("/auth/logout")
async def logout(authorization: Optional[str] = Header(None)):
    if authorization:
        token = authorization.replace("Bearer ", "")
        await db.user_sessions.delete_one({"session_token": token})
    return {"status": "logged out"}

# ===== REQUEST ENDPOINTS =====

@api_router.post("/requests", status_code=201)
async def create_request(req: RequestCreate):
    # Check if already exists
    existing = await db.requests.find_one({
        "$or": [
            {"email": req.email},
            {"university_code": req.university_code}
        ]
    })
    
    if existing:
        raise HTTPException(status_code=400, detail="Request already exists with this email or university code")
    
    # Check if user already exists
    existing_user = await db.users.find_one({
        "$or": [
            {"email": req.email},
            {"university_code": req.university_code}
        ]
    })
    
    if existing_user:
        raise HTTPException(status_code=400, detail="User already exists")
    
    request_obj = Request(**req.model_dump())
    await db.requests.insert_one(request_obj.model_dump())
    
    return request_obj

@api_router.get("/requests")
async def get_requests(current_user: dict = Depends(require_admin)):
    requests = await db.requests.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    
    # Get vote counts for each request
    for req in requests:
        if req["status"] == "pending":
            votes = await db.votes.find({"request_id": req["request_id"]}, {"_id": 0}).to_list(1000)
            req["vote_counts"] = {
                "yes": len([v for v in votes if v["vote"] == "yes"]),
                "no": len([v for v in votes if v["vote"] == "no"]),
                "abstention": len([v for v in votes if v["vote"] == "abstention"])
            }
            req["total_votes"] = len(votes)
    
    return requests

@api_router.post("/requests/{request_id}/decide")
async def decide_request(request_id: str, decision: RequestDecision, current_user: dict = Depends(require_admin)):
    # Get request
    request = await db.requests.find_one({"request_id": request_id}, {"_id": 0})
    if not request:
        raise HTTPException(status_code=404, detail="Request not found")
    
    if request["status"] != "pending":
        raise HTTPException(status_code=400, detail="Request already decided")
    
    # Update request
    update_data = {
        "status": decision.decision,
        "decided_by": current_user["user_id"],
        "decided_at": datetime.now(timezone.utc)
    }
    
    if decision.rejection_reason:
        update_data["rejection_reason"] = decision.rejection_reason
    
    await db.requests.update_one(
        {"request_id": request_id},
        {"$set": update_data}
    )
    
    # If approved, create user
    if decision.decision == "approved":
        user = User(
            email=request["email"],
            full_name=request["full_name"],
            university_code=request["university_code"],
            phone_number=request["phone_number"],
            role="member"
        )
        await db.users.insert_one(user.model_dump())
        
        # Send push notification
        try:
            await send_push(
                recipients=[user.user_id],
                data={
                    "title": "¡Solicitud Aprobada! 🎉",
                    "message": f"Tu solicitud ha sido aprobada. Ya puedes iniciar sesión en ByteCode.",
                }
            )
        except Exception as e:
            logger.warning(f"Failed to send approval notification: {e}")
    else:
        # Rejection notification will be delivered next time user logs in
        # (no push token available yet since they haven't been approved)
        logger.info(f"Request {request_id} rejected. Reason: {decision.rejection_reason}")
    
    return {"status": "success"}

# ===== VOTE ENDPOINTS =====

@api_router.post("/votes")
async def create_vote(vote: VoteCreate, current_user: dict = Depends(get_current_user)):
    # Check if request exists
    request = await db.requests.find_one({"request_id": vote.request_id}, {"_id": 0})
    if not request:
        raise HTTPException(status_code=404, detail="Request not found")
    
    if request["status"] != "pending":
        raise HTTPException(status_code=400, detail="Request is not pending")
    
    # Check if already voted
    existing = await db.votes.find_one({
        "request_id": vote.request_id,
        "user_id": current_user["user_id"]
    })
    
    if existing:
        # Update vote
        await db.votes.update_one(
            {"request_id": vote.request_id, "user_id": current_user["user_id"]},
            {"$set": {"vote": vote.vote}}
        )
        return {"status": "updated"}
    else:
        # Create new vote
        vote_obj = Vote(
            request_id=vote.request_id,
            user_id=current_user["user_id"],
            vote=vote.vote
        )
        await db.votes.insert_one(vote_obj.model_dump())
        return {"status": "created"}

@api_router.get("/votes/request/{request_id}")
async def get_request_votes(request_id: str, current_user: dict = Depends(get_current_user)):
    votes = await db.votes.find({"request_id": request_id}, {"_id": 0}).to_list(1000)
    
    # Get voter details
    for vote in votes:
        user = await db.users.find_one({"user_id": vote["user_id"]}, {"_id": 0, "full_name": 1})
        if user:
            vote["voter_name"] = user["full_name"]
    
    return votes

# ===== SESSION ENDPOINTS =====

@api_router.post("/sessions", status_code=201)
async def create_study_session(session: SessionCreate, current_user: dict = Depends(require_admin)):
    # Get all active members
    members = await db.users.find(
        {"role": "member", "is_active": True},
        {"_id": 0, "user_id": 1}
    ).to_list(1000)
    
    member_ids = [m["user_id"] for m in members]
    
    # Get presenter history
    history = await db.presenter_history.find({}, {"_id": 0}).to_list(10000)
    
    # Count presentations per member
    presentation_counts = {}
    for h in history:
        user_id = h["user_id"]
        presentation_counts[user_id] = presentation_counts.get(user_id, 0) + 1
    
    # Sort members by presentation count (ascending)
    sorted_members = sorted(member_ids, key=lambda x: presentation_counts.get(x, 0))
    
    # Select 2-3 presenters
    num_presenters = min(3, len(sorted_members))
    if num_presenters < 2 and len(sorted_members) >= 2:
        num_presenters = 2
    
    selected_presenters = sorted_members[:num_presenters]
    
    # Create session
    session_obj = Session(
        **session.model_dump(),
        presenters=selected_presenters,
        created_by=current_user["user_id"]
    )
    
    await db.sessions.insert_one(session_obj.model_dump())
    
    # Add to presenter history
    for presenter_id in selected_presenters:
        history_obj = PresenterHistory(
            user_id=presenter_id,
            session_id=session_obj.session_id
        )
        await db.presenter_history.insert_one(history_obj.model_dump())
    
    # Send notifications to presenters
    try:
        await send_push(
            recipients=selected_presenters,
            data={
                "title": "Nueva Sesión Programada",
                "message": f"Has sido asignado como expositor para: {session.title}",
                "action_url": f"/session/{session_obj.session_id}"
            }
        )
    except Exception as e:
        logger.warning(f"Failed to send session notification: {e}")
    
    return session_obj

@api_router.get("/sessions")
async def get_sessions(current_user: dict = Depends(get_current_user)):
    sessions = await db.sessions.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    
    # Get presenter names
    for session in sessions:
        presenter_names = []
        for presenter_id in session.get("presenters", []):
            user = await db.users.find_one({"user_id": presenter_id}, {"_id": 0, "full_name": 1})
            if user:
                presenter_names.append(user["full_name"])
        session["presenter_names"] = presenter_names
    
    return sessions

@api_router.get("/sessions/{session_id}")
async def get_session(session_id: str, current_user: dict = Depends(get_current_user)):
    session = await db.sessions.find_one({"session_id": session_id}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    # Get presenter names
    presenter_names = []
    for presenter_id in session.get("presenters", []):
        user = await db.users.find_one({"user_id": presenter_id}, {"_id": 0, "full_name": 1})
        if user:
            presenter_names.append(user["full_name"])
    session["presenter_names"] = presenter_names
    
    # Get materials
    materials = await db.materials.find({"session_id": session_id}, {"_id": 0}).to_list(1000)
    session["materials"] = materials
    
    return session

# ===== ATTENDANCE ENDPOINTS =====

@api_router.post("/attendance")
async def record_attendance(attendance: AttendanceCreate, current_user: dict = Depends(require_admin)):
    # Get session
    session = await db.sessions.find_one({"session_id": attendance.session_id}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    # Get all members
    all_members = await db.users.find(
        {"role": "member", "is_active": True},
        {"_id": 0, "user_id": 1}
    ).to_list(1000)
    
    member_ids = [m["user_id"] for m in all_members]
    
    # Record attendance
    expelled_users = []
    for member_id in member_ids:
        present = member_id in attendance.attendees
        
        # Check if already recorded
        existing = await db.attendance.find_one({
            "session_id": attendance.session_id,
            "user_id": member_id
        })
        
        if existing:
            continue
        
        # Create attendance record
        att_obj = Attendance(
            session_id=attendance.session_id,
            user_id=member_id,
            present=present
        )
        await db.attendance.insert_one(att_obj.model_dump())
        
        # Update absence count
        if not present:
            user = await db.users.find_one({"user_id": member_id}, {"_id": 0})
            new_absence_count = user.get("absences_count", 0) + 1
            
            await db.users.update_one(
                {"user_id": member_id},
                {"$set": {"absences_count": new_absence_count}}
            )
            
            # Check if should be expelled
            if new_absence_count >= 3:
                await db.users.update_one(
                    {"user_id": member_id},
                    {"$set": {"is_active": False}}
                )
                expelled_users.append(member_id)
                
                # Send expulsion notification
                try:
                    await send_push(
                        recipients=[member_id],
                        data={
                            "title": "Expulsado del Círculo",
                            "message": "Has sido expulsado por acumular 3 faltas.",
                        }
                    )
                except Exception as e:
                    logger.warning(f"Failed to send expulsion notification: {e}")
    
    return {
        "status": "success",
        "expelled_users": expelled_users
    }

@api_router.get("/attendance/session/{session_id}")
async def get_session_attendance(session_id: str, current_user: dict = Depends(get_current_user)):
    attendance = await db.attendance.find({"session_id": session_id}, {"_id": 0}).to_list(1000)
    
    # Get user details
    for att in attendance:
        user = await db.users.find_one({"user_id": att["user_id"]}, {"_id": 0, "full_name": 1})
        if user:
            att["user_name"] = user["full_name"]
    
    return attendance

# ===== MATERIAL ENDPOINTS =====

class MaterialUpload(BaseModel):
    session_id: str
    filename: str
    file_data: str  # base64
    file_type: str
    file_size: int

@api_router.post("/materials/upload-base64", status_code=201)
async def upload_material_base64(
    body: MaterialUpload,
    current_user: dict = Depends(require_admin)
):
    """Alternative upload endpoint using base64 JSON payload to bypass ingress upload limits."""
    # Check session exists
    session = await db.sessions.find_one({"session_id": body.session_id}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    # Check size limit (25 MB)
    if body.file_size > 25 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File size exceeds 25 MB limit")
    
    # Create material
    material = Material(
        session_id=body.session_id,
        filename=body.filename,
        file_data=body.file_data,
        file_type=body.file_type,
        file_size=body.file_size,
        uploaded_by=current_user["user_id"]
    )
    
    await db.materials.insert_one(material.model_dump())
    
    return {"status": "success", "material_id": material.material_id}

@api_router.post("/materials", status_code=201)
async def upload_material(
    session_id: str = Form(...),
    file: UploadFile = File(...),
    current_user: dict = Depends(require_admin)
):
    # Check session exists
    session = await db.sessions.find_one({"session_id": session_id}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    # Read file
    file_content = await file.read()
    file_size = len(file_content)
    
    # Check size limit (25 MB)
    if file_size > 25 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File size exceeds 25 MB limit")
    
    # Encode to base64
    file_base64 = base64.b64encode(file_content).decode('utf-8')
    
    # Create material
    material = Material(
        session_id=session_id,
        filename=file.filename,
        file_data=file_base64,
        file_type=file.content_type,
        file_size=file_size,
        uploaded_by=current_user["user_id"]
    )
    
    await db.materials.insert_one(material.model_dump())
    
    return {"status": "success", "material_id": material.material_id}

@api_router.get("/materials/session/{session_id}")
async def get_session_materials(session_id: str, current_user: dict = Depends(get_current_user)):
    materials = await db.materials.find(
        {"session_id": session_id},
        {"_id": 0, "file_data": 0}  # Exclude file data from list
    ).to_list(1000)
    
    return materials

@api_router.get("/materials/{material_id}")
async def get_material(material_id: str, current_user: dict = Depends(get_current_user)):
    material = await db.materials.find_one({"material_id": material_id}, {"_id": 0})
    if not material:
        raise HTTPException(status_code=404, detail="Material not found")
    
    return material

# ===== POLL ENDPOINTS =====

@api_router.post("/polls", status_code=201)
async def create_poll(poll: PollCreate, current_user: dict = Depends(require_admin)):
    poll_obj = Poll(
        **poll.model_dump(),
        created_by=current_user["user_id"]
    )
    
    await db.polls.insert_one(poll_obj.model_dump())
    
    # Send notification to all members
    try:
        members = await db.users.find(
            {"role": "member", "is_active": True},
            {"_id": 0, "user_id": 1}
        ).to_list(1000)
        
        member_ids = [m["user_id"] for m in members]
        
        await send_push(
            recipients=member_ids,
            data={
                "title": "Nueva Votación",
                "message": f"{poll.title}",
                "action_url": f"/polls"
            }
        )
    except Exception as e:
        logger.warning(f"Failed to send poll notification: {e}")
    
    return poll_obj

@api_router.get("/polls")
async def get_polls(current_user: dict = Depends(get_current_user)):
    polls = await db.polls.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    
    # Get vote counts
    for poll in polls:
        votes = await db.poll_votes.find({"poll_id": poll["poll_id"]}, {"_id": 0}).to_list(1000)
        
        # Count votes per option
        vote_counts = [0] * len(poll["options"])
        for vote in votes:
            if 0 <= vote["option_index"] < len(vote_counts):
                vote_counts[vote["option_index"]] += 1
        
        poll["vote_counts"] = vote_counts
        poll["total_votes"] = len(votes)
        
        # Check if current user voted
        user_vote = await db.poll_votes.find_one({
            "poll_id": poll["poll_id"],
            "user_id": current_user["user_id"]
        }, {"_id": 0})
        
        poll["user_voted"] = user_vote is not None
        if user_vote:
            poll["user_vote_option"] = user_vote["option_index"]
    
    return polls

@api_router.post("/poll-votes")
async def create_poll_vote(vote: PollVoteCreate, current_user: dict = Depends(get_current_user)):
    # Check poll exists
    poll = await db.polls.find_one({"poll_id": vote.poll_id}, {"_id": 0})
    if not poll:
        raise HTTPException(status_code=404, detail="Poll not found")
    
    # Check if already voted
    existing = await db.poll_votes.find_one({
        "poll_id": vote.poll_id,
        "user_id": current_user["user_id"]
    })
    
    if existing:
        # Update vote
        await db.poll_votes.update_one(
            {"poll_id": vote.poll_id, "user_id": current_user["user_id"]},
            {"$set": {"option_index": vote.option_index}}
        )
        return {"status": "updated"}
    else:
        # Create new vote
        vote_obj = PollVote(
            poll_id=vote.poll_id,
            user_id=current_user["user_id"],
            option_index=vote.option_index
        )
        await db.poll_votes.insert_one(vote_obj.model_dump())
        return {"status": "created"}

# ===== MEMBER ENDPOINTS =====

@api_router.get("/members")
async def get_members(current_user: dict = Depends(get_current_user)):
    members = await db.users.find(
        {"role": {"$in": ["member", "admin"]}},
        {"_id": 0}
    ).to_list(1000)
    
    return members

@api_router.post("/members/{user_id}/promote")
async def promote_to_admin(user_id: str, current_user: dict = Depends(require_admin)):
    # Get user
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    if user["role"] == "admin":
        raise HTTPException(status_code=400, detail="User is already an admin")
    
    # Promote to admin
    await db.users.update_one(
        {"user_id": user_id},
        {"$set": {"role": "admin"}}
    )
    
    return {"status": "success"}

@api_router.post("/members/{user_id}/demote")
async def demote_from_admin(user_id: str, current_user: dict = Depends(require_super_admin)):
    # Get user
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    if user["role"] == "super_admin":
        raise HTTPException(status_code=400, detail="Cannot demote super admin")
    
    # Demote to member
    await db.users.update_one(
        {"user_id": user_id},
        {"$set": {"role": "member"}}
    )
    
    return {"status": "success"}

@api_router.post("/members/{user_id}/expel")
async def expel_member(user_id: str, current_user: dict = Depends(require_admin)):
    # Get user
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    if user["role"] in ["admin", "super_admin"]:
        raise HTTPException(status_code=400, detail="Cannot expel admin")
    
    # Expel
    await db.users.update_one(
        {"user_id": user_id},
        {"$set": {"is_active": False}}
    )
    
    # Send notification
    try:
        await send_push(
            recipients=[user_id],
            data={
                "title": "Expulsado del Círculo",
                "message": "Has sido expulsado del círculo de estudios por un administrador.",
            }
        )
    except Exception as e:
        logger.warning(f"Failed to send expulsion notification: {e}")
    
    return {"status": "success"}

# ===== ANNOUNCEMENT ENDPOINTS =====

@api_router.post("/announcements", status_code=201)
async def create_announcement(announcement: AnnouncementCreate, current_user: dict = Depends(require_admin)):
    if announcement.priority not in ["normal", "important", "urgent"]:
        raise HTTPException(status_code=400, detail="Invalid priority")
    
    announcement_obj = Announcement(
        title=announcement.title,
        content=announcement.content,
        priority=announcement.priority,
        created_by=current_user["user_id"],
        created_by_name=current_user["full_name"]
    )
    
    await db.announcements.insert_one(announcement_obj.model_dump())
    
    # Send push notification to all active members
    try:
        members = await db.users.find(
            {"is_active": True},
            {"_id": 0, "user_id": 1}
        ).to_list(1000)
        
        member_ids = [m["user_id"] for m in members if m["user_id"] != current_user["user_id"]]
        
        priority_emoji = "📢" if announcement.priority == "normal" else "⚠️" if announcement.priority == "important" else "🚨"
        
        await send_push(
            recipients=member_ids,
            data={
                "title": f"{priority_emoji} Nuevo Comunicado",
                "message": announcement.title,
                "action_url": "/announcements"
            }
        )
    except Exception as e:
        logger.warning(f"Failed to send announcement notification: {e}")
    
    return announcement_obj

@api_router.get("/announcements")
async def get_announcements(current_user: dict = Depends(get_current_user)):
    announcements = await db.announcements.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return announcements

@api_router.delete("/announcements/{announcement_id}")
async def delete_announcement(announcement_id: str, current_user: dict = Depends(require_admin)):
    result = await db.announcements.delete_one({"announcement_id": announcement_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Announcement not found")
    return {"status": "success"}

# ===== PROFILE ENDPOINTS =====

@api_router.put("/profile")
async def update_profile(update: UserUpdate, current_user: dict = Depends(get_current_user)):
    update_data = {k: v for k, v in update.model_dump().items() if v is not None}
    
    if update_data:
        await db.users.update_one(
            {"user_id": current_user["user_id"]},
            {"$set": update_data}
        )
    
    # Get updated user
    user = await db.users.find_one({"user_id": current_user["user_id"]}, {"_id": 0})
    return user

# ===== INITIALIZATION =====

@app.on_event("startup")
async def startup_db():
    # Create indexes
    await db.users.create_index("email", unique=True)
    await db.users.create_index("user_id", unique=True)
    await db.users.create_index("university_code", unique=True)
    await db.user_sessions.create_index("session_token", unique=True)
    await db.user_sessions.create_index("user_id")
    await db.requests.create_index("request_id", unique=True)
    await db.requests.create_index("email")
    await db.sessions.create_index("session_id", unique=True)
    
    # Create super admin if not exists
    super_admin = await db.users.find_one({"role": "super_admin"}, {"_id": 0})
    if not super_admin:
        super_admin = User(
            email="gesh150109@gmail.com",
            full_name="Gabriel Shahuano",
            university_code="SUPER001",
            phone_number="0000000000",
            role="super_admin"
        )
        await db.users.insert_one(super_admin.model_dump())
        logger.info("Super admin created: Gabriel Shahuano")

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
    client.close()
    await _push_client.aclose()
