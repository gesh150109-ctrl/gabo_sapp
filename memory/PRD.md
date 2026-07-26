# ByteCode - Círculo de Estudios (Study Circle Platform)

## Product Overview
ByteCode is a comprehensive mobile application for managing a university study circle. It handles the complete lifecycle from membership applications through session management, attendance tracking, materials sharing, and community voting.

## Target Users
- **Super Admin**: Gabriel Shahuano (creator, cannot be removed)
- **Administrators**: Manage requests, sessions, attendance, members
- **Members**: Vote on requests/polls, attend sessions, access materials
- **Applicants**: Submit membership requests

## Core Features

### 1. Membership Request & Voting System
- Public form for new applicants (no auth required)
- Applicants provide: full name, email, university code, phone number
- All members vote yes/no/abstention on pending requests
- Only administrators can final-approve or reject requests
- Push notifications on approval/rejection

### 2. Authentication (Google OAuth via Emergent)
- Members login with Google account
- Email must match the approved request
- Session-based auth with 7-day expiry
- Secure token storage (expo-secure-store)

### 3. Session Management
- Admins create study sessions (title, description, location, date, time)
- System auto-assigns 2-3 presenters per session
- Fair rotation algorithm: sorted by presentation count ascending
- Presenters receive push notification when assigned

### 4. Attendance Control
- Admins mark presence/absence for each session
- Auto-expulsion: Members with 3+ absences become inactive
- Warning shown at 2 absences (at-risk state)
- Admins can also manually expel members

### 5. Materials Repository
- Upload files (PDF, Word, PPT, images, up to 25MB)
- Base64 storage in MongoDB
- Organized by session
- Members can download materials

### 6. Polls/Votaciones
- Admins create polls (yes/no/abstention OR custom options)
- Real-time vote counting with visual progress bars
- All members can vote once (can change vote)
- Notifications sent when new polls created

### 7. Member Management
- View all members with roles and status
- Admins can promote members to admin
- **Only super admin** can demote admins back to member
- Admins can expel non-admin members
- Warning shown for at-risk members (2+ absences)

### 8. Profile Management
- Users can view and edit their profile
- Editable: full name, phone number
- Read-only: email, university code, role, absences count

## Technical Architecture

### Backend (FastAPI + MongoDB)
- **Port**: 8001
- **Database**: MongoDB (local)
- **Auth**: Google OAuth via demobackend.emergentagent.com
- **File Storage**: Base64 in MongoDB (25MB limit per file)
- **Push Notifications**: Emergent managed service (SuprSend relay)

### Frontend (Expo React Native)
- **Router**: expo-router (file-based routing)
- **Auth Storage**: expo-secure-store
- **UI Framework**: React Native + StyleSheet
- **Icons**: @expo/vector-icons (Ionicons)
- **File Picker**: expo-document-picker
- **Design**: Dark theme with cyan accent (#00D9FF)

### Database Collections
- `users`: Members with role, university_code, phone
- `user_sessions`: Auth session tokens
- `requests`: Membership applications
- `votes`: Votes on membership requests
- `sessions`: Study sessions
- `attendance`: Session attendance records
- `materials`: Uploaded files (base64)
- `polls`: Community polls
- `poll_votes`: Poll responses
- `presenter_history`: Track presenter assignments for rotation

## Business Rules

1. **Super Admin cannot be demoted or expelled**
2. **Only super admin can demote other admins**
3. **Presenter rotation**: Members with fewest presentations get selected first
4. **Auto-expulsion**: 3 absences = automatic inactive status
5. **Duplicate prevention**: Same email or university_code cannot apply twice
6. **File size limit**: 25MB per material upload
7. **Session voting**: All active members can vote on new applications

## Deployment Notes

### Push Notifications Setup (Required for Android)
1. User must provide `google-services.json` from Firebase Console
2. Place in `/app/frontend/google-services.json`
3. `EMERGENT_PUSH_KEY` is auto-configured during deployment
4. Feature only works after deployment and build generation (not in Expo Go)

### Environment Variables
- `MONGO_URL`: MongoDB connection string
- `DB_NAME`: Database name
- `EMERGENT_PUSH_KEY`: Auto-set during deployment
- `EXPO_PUBLIC_BACKEND_URL`: Backend URL (frontend)

## Version History
- **v1.0** (Feb 2026): Initial release with all core features

## Future Enhancements (Not Implemented)
- Email notifications as fallback for push
- Session calendar view
- Chat/messaging between members
- Analytics dashboard
- Export attendance reports
