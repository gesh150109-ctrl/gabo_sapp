"""End-to-end backend tests for ByteCode study circle app."""
import io
import uuid
import pytest
import requests


# --- Public request submission ---
class TestPublicRequests:
    def test_create_request_success(self, base_url, api_client):
        payload = {
            "full_name": "TEST_User Uno",
            "email": f"TEST_{uuid.uuid4().hex[:8]}@example.com",
            "university_code": f"TESTU{uuid.uuid4().hex[:6]}",
            "phone_number": "5551110000",
        }
        r = api_client.post(f"{base_url}/api/requests", json=payload)
        assert r.status_code == 201, r.text
        data = r.json()
        assert data["email"] == payload["email"]
        assert data["status"] == "pending"
        assert data["request_id"].startswith("req_")

    def test_create_request_validation_error(self, base_url, api_client):
        r = api_client.post(f"{base_url}/api/requests", json={"email": "not-an-email"})
        assert r.status_code == 422

    def test_create_request_duplicate_rejected(self, base_url, api_client):
        payload = {
            "full_name": "TEST_Dup",
            "email": f"TEST_dup_{uuid.uuid4().hex[:6]}@example.com",
            "university_code": f"TESTD{uuid.uuid4().hex[:6]}",
            "phone_number": "5552220000",
        }
        r1 = api_client.post(f"{base_url}/api/requests", json=payload)
        assert r1.status_code == 201
        r2 = api_client.post(f"{base_url}/api/requests", json=payload)
        assert r2.status_code == 400
        assert "already exists" in r2.json()["detail"].lower()


# --- Auth guard ---
class TestAuthGuards:
    def test_me_requires_token(self, base_url, api_client):
        r = api_client.get(f"{base_url}/api/auth/me")
        assert r.status_code == 401

    def test_requests_list_requires_admin(self, base_url, api_client):
        r = api_client.get(f"{base_url}/api/requests")
        assert r.status_code == 401

    def test_invalid_token(self, base_url, api_client):
        r = api_client.get(
            f"{base_url}/api/auth/me",
            headers={"Authorization": "Bearer invalid-xyz"},
        )
        assert r.status_code == 401


# --- Super admin seed check ---
class TestSuperAdminSeed:
    def test_super_admin_exists(self, base_url, admin_headers):
        r = requests.get(f"{base_url}/api/auth/me", headers=admin_headers)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["email"] == "gesh150109@gmail.com"
        assert data["role"] == "super_admin"
        assert data["full_name"] == "Gabriel Shahuano"


# --- Approve request creating a user ---
class TestRequestApprovalFlow:
    @pytest.fixture(scope="class")
    def approved_user(self, base_url, admin_headers):
        payload = {
            "full_name": "TEST_ApprovedMember",
            "email": f"TEST_approve_{uuid.uuid4().hex[:6]}@example.com",
            "university_code": f"TESTA{uuid.uuid4().hex[:6]}",
            "phone_number": "5553330000",
        }
        r = requests.post(f"{base_url}/api/requests", json=payload)
        assert r.status_code == 201
        req_id = r.json()["request_id"]

        r2 = requests.post(
            f"{base_url}/api/requests/{req_id}/decide",
            json={"decision": "approved"},
            headers=admin_headers,
        )
        assert r2.status_code == 200, r2.text
        return payload

    def test_user_created_after_approval(self, base_url, admin_headers, approved_user):
        r = requests.get(f"{base_url}/api/members", headers=admin_headers)
        assert r.status_code == 200
        emails = [m["email"] for m in r.json()]
        assert approved_user["email"] in emails

    def test_reject_second_decision_fails(self, base_url, admin_headers, approved_user):
        # find a fresh request for rejection
        payload = {
            "full_name": "TEST_RejectMe",
            "email": f"TEST_reject_{uuid.uuid4().hex[:6]}@example.com",
            "university_code": f"TESTR{uuid.uuid4().hex[:6]}",
            "phone_number": "5554440000",
        }
        r = requests.post(f"{base_url}/api/requests", json=payload)
        req_id = r.json()["request_id"]

        r2 = requests.post(
            f"{base_url}/api/requests/{req_id}/decide",
            json={"decision": "rejected", "rejection_reason": "test reject"},
            headers=admin_headers,
        )
        assert r2.status_code == 200

        # second decision should 400
        r3 = requests.post(
            f"{base_url}/api/requests/{req_id}/decide",
            json={"decision": "approved"},
            headers=admin_headers,
        )
        assert r3.status_code == 400


# --- Members: promote/demote/expel/profile ---
class TestMemberManagement:
    @pytest.fixture(scope="class")
    def approved_member_id(self, base_url, admin_headers):
        payload = {
            "full_name": "TEST_MgmtMember",
            "email": f"TEST_mgmt_{uuid.uuid4().hex[:6]}@example.com",
            "university_code": f"TESTM{uuid.uuid4().hex[:6]}",
            "phone_number": "5555550000",
        }
        r = requests.post(f"{base_url}/api/requests", json=payload)
        req_id = r.json()["request_id"]
        requests.post(
            f"{base_url}/api/requests/{req_id}/decide",
            json={"decision": "approved"},
            headers=admin_headers,
        )
        members = requests.get(f"{base_url}/api/members", headers=admin_headers).json()
        for m in members:
            if m["email"] == payload["email"]:
                return m["user_id"]
        pytest.fail("member not found after approval")

    def test_promote_to_admin(self, base_url, admin_headers, approved_member_id):
        r = requests.post(
            f"{base_url}/api/members/{approved_member_id}/promote",
            headers=admin_headers,
        )
        assert r.status_code == 200
        members = requests.get(f"{base_url}/api/members", headers=admin_headers).json()
        m = next(x for x in members if x["user_id"] == approved_member_id)
        assert m["role"] == "admin"

    def test_demote_requires_super_admin(self, base_url, admin_headers, approved_member_id):
        r = requests.post(
            f"{base_url}/api/members/{approved_member_id}/demote",
            headers=admin_headers,
        )
        # super_admin is the seeded token user so it's allowed => 200
        assert r.status_code == 200
        members = requests.get(f"{base_url}/api/members", headers=admin_headers).json()
        m = next(x for x in members if x["user_id"] == approved_member_id)
        assert m["role"] == "member"

    def test_expel_member(self, base_url, admin_headers, approved_member_id):
        r = requests.post(
            f"{base_url}/api/members/{approved_member_id}/expel",
            headers=admin_headers,
        )
        assert r.status_code == 200

    def test_update_profile(self, base_url, admin_headers):
        r = requests.put(
            f"{base_url}/api/profile",
            json={"phone_number": "9999999999"},
            headers=admin_headers,
        )
        assert r.status_code == 200
        assert r.json()["phone_number"] == "9999999999"


# --- Sessions with auto-presenter assignment ---
class TestSessionsAndPresenters:
    @pytest.fixture(scope="class")
    def member_ids(self, base_url, admin_headers):
        ids = []
        for i in range(3):
            payload = {
                "full_name": f"TEST_Presenter{i}",
                "email": f"TEST_pres{i}_{uuid.uuid4().hex[:6]}@example.com",
                "university_code": f"TESTP{i}{uuid.uuid4().hex[:5]}",
                "phone_number": f"555666{i:04d}",
            }
            r = requests.post(f"{base_url}/api/requests", json=payload)
            req_id = r.json()["request_id"]
            requests.post(
                f"{base_url}/api/requests/{req_id}/decide",
                json={"decision": "approved"},
                headers=admin_headers,
            )
        members = requests.get(f"{base_url}/api/members", headers=admin_headers).json()
        return [m["user_id"] for m in members if m["role"] == "member" and m["is_active"]]

    def test_create_session_auto_presenters(self, base_url, admin_headers, member_ids):
        assert len(member_ids) >= 2
        r = requests.post(
            f"{base_url}/api/sessions",
            json={
                "title": "TEST_Session1",
                "description": "d",
                "location": "loc",
                "date": "2026-02-01",
                "time": "10:00",
            },
            headers=admin_headers,
        )
        assert r.status_code == 201, r.text
        sess = r.json()
        assert 2 <= len(sess["presenters"]) <= 3
        assert all(p in member_ids for p in sess["presenters"])

    def test_presenter_rotation(self, base_url, admin_headers, member_ids):
        # After 1st session, previously-assigned should have count 1.
        # Newly assigned should include members not yet presented.
        r = requests.post(
            f"{base_url}/api/sessions",
            json={
                "title": "TEST_Session2",
                "description": "d",
                "location": "loc",
                "date": "2026-02-08",
                "time": "10:00",
            },
            headers=admin_headers,
        )
        assert r.status_code == 201
        # Fetch previously assigned presenters via sessions list
        sessions = requests.get(f"{base_url}/api/sessions", headers=admin_headers).json()
        s1 = next(s for s in sessions if s["title"] == "TEST_Session1")
        s2 = next(s for s in sessions if s["title"] == "TEST_Session2")
        # Rotation must prefer members not in s1's presenters when available
        untouched = set(member_ids) - set(s1["presenters"])
        if untouched:
            assert set(s2["presenters"]) & untouched, "rotation didn't prefer un-presented"

    def test_get_sessions_includes_presenter_names(self, base_url, admin_headers):
        r = requests.get(f"{base_url}/api/sessions", headers=admin_headers)
        assert r.status_code == 200
        for s in r.json():
            assert "presenter_names" in s


# --- Attendance & auto-expulsion at 3 absences ---
class TestAttendanceExpulsion:
    def test_three_absences_deactivates_member(self, base_url, admin_headers, db, event_loop):
        # Create one dedicated member
        payload = {
            "full_name": "TEST_AbsentMember",
            "email": f"TEST_absent_{uuid.uuid4().hex[:6]}@example.com",
            "university_code": f"TESTX{uuid.uuid4().hex[:6]}",
            "phone_number": "5557770000",
        }
        r = requests.post(f"{base_url}/api/requests", json=payload)
        req_id = r.json()["request_id"]
        requests.post(
            f"{base_url}/api/requests/{req_id}/decide",
            json={"decision": "approved"},
            headers=admin_headers,
        )
        members = requests.get(f"{base_url}/api/members", headers=admin_headers).json()
        target = next(m for m in members if m["email"] == payload["email"])
        target_id = target["user_id"]

        # Create 3 sessions and mark this member absent in each
        for i in range(3):
            sr = requests.post(
                f"{base_url}/api/sessions",
                json={
                    "title": f"TEST_AttSess{i}_{uuid.uuid4().hex[:4]}",
                    "description": "d", "location": "l",
                    "date": "2026-03-01", "time": "10:00",
                },
                headers=admin_headers,
            )
            assert sr.status_code == 201
            sid = sr.json()["session_id"]
            # Present list = everyone active EXCEPT target
            all_active = requests.get(f"{base_url}/api/members", headers=admin_headers).json()
            attendees = [m["user_id"] for m in all_active if m["is_active"] and m["user_id"] != target_id]
            ar = requests.post(
                f"{base_url}/api/attendance",
                json={"session_id": sid, "attendees": attendees},
                headers=admin_headers,
            )
            assert ar.status_code == 200, ar.text

        # Verify user is deactivated
        async def _check():
            u = await db.users.find_one({"user_id": target_id}, {"_id": 0})
            return u
        u = event_loop.run_until_complete(_check())
        assert u["absences_count"] >= 3
        assert u["is_active"] is False


# --- Polls ---
class TestPolls:
    def test_create_and_vote_poll(self, base_url, admin_headers):
        r = requests.post(
            f"{base_url}/api/polls",
            json={
                "title": f"TEST_Poll_{uuid.uuid4().hex[:6]}",
                "description": "d",
                "options": ["A", "B", "C"],
                "poll_type": "custom",
            },
            headers=admin_headers,
        )
        assert r.status_code == 201, r.text
        pid = r.json()["poll_id"]

        v = requests.post(
            f"{base_url}/api/poll-votes",
            json={"poll_id": pid, "option_index": 1},
            headers=admin_headers,
        )
        assert v.status_code == 200
        assert v.json()["status"] == "created"

        # update
        v2 = requests.post(
            f"{base_url}/api/poll-votes",
            json={"poll_id": pid, "option_index": 2},
            headers=admin_headers,
        )
        assert v2.json()["status"] == "updated"

        polls = requests.get(f"{base_url}/api/polls", headers=admin_headers).json()
        p = next(x for x in polls if x["poll_id"] == pid)
        assert p["total_votes"] == 1
        assert p["vote_counts"][2] == 1
        assert p["user_voted"] is True

    def test_yes_no_abstention_poll(self, base_url, admin_headers):
        r = requests.post(
            f"{base_url}/api/polls",
            json={
                "title": f"TEST_YNAPoll_{uuid.uuid4().hex[:6]}",
                "description": "d",
                "options": ["yes", "no", "abstention"],
                "poll_type": "yes_no_abstention",
            },
            headers=admin_headers,
        )
        assert r.status_code == 201
        assert r.json()["poll_type"] == "yes_no_abstention"


# --- Materials ---
class TestMaterials:
    def test_upload_and_download(self, base_url, admin_headers):
        # Create session
        sr = requests.post(
            f"{base_url}/api/sessions",
            json={
                "title": f"TEST_MatSess_{uuid.uuid4().hex[:4]}",
                "description": "d", "location": "l",
                "date": "2026-04-01", "time": "10:00",
            },
            headers=admin_headers,
        )
        sid = sr.json()["session_id"]

        content = b"TEST_hello world PDF content"
        headers = {"Authorization": admin_headers["Authorization"]}
        r = requests.post(
            f"{base_url}/api/materials",
            data={"session_id": sid},
            files={"file": ("TEST_doc.txt", io.BytesIO(content), "text/plain")},
            headers=headers,
        )
        assert r.status_code == 201, r.text
        mid = r.json()["material_id"]

        listing = requests.get(
            f"{base_url}/api/materials/session/{sid}", headers=admin_headers
        ).json()
        assert any(m["material_id"] == mid for m in listing)
        assert all("file_data" not in m for m in listing)

        detail = requests.get(
            f"{base_url}/api/materials/{mid}", headers=admin_headers
        ).json()
        assert detail["file_size"] == len(content)
        assert detail["filename"] == "TEST_doc.txt"
        assert "file_data" in detail

    def test_reject_oversize_file(self, base_url, admin_headers):
        sr = requests.post(
            f"{base_url}/api/sessions",
            json={
                "title": f"TEST_BigSess_{uuid.uuid4().hex[:4]}",
                "description": "d", "location": "l",
                "date": "2026-04-02", "time": "10:00",
            },
            headers=admin_headers,
        )
        sid = sr.json()["session_id"]
        big = b"x" * (26 * 1024 * 1024)  # 26MB
        headers = {"Authorization": admin_headers["Authorization"]}
        r = requests.post(
            f"{base_url}/api/materials",
            data={"session_id": sid},
            files={"file": ("TEST_big.bin", io.BytesIO(big), "application/octet-stream")},
            headers=headers,
        )
        assert r.status_code in (400, 404, 413), r.status_code
        # 413 = edge (cloudflare/ingress) rejects before backend
        # 400 = backend own 25MB check triggers
        if r.status_code == 400:
            assert "25" in r.json()["detail"]
