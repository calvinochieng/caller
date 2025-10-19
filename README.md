# Zero Call

A modern, WebRTC-based peer-to-peer voice calling application with a sleek phone-like interface. Make crystal-clear voice calls directly through your browser without requiring traditional phone infrastructure.

![Zero Call Interface](https://via.placeholder.com/800x400/0b0f14/2ecc71?text=Zero+Call+Interface)

## 🌟 Features

### Core Functionality
- **Real-time Voice Calls**: High-quality peer-to-peer audio communication using WebRTC
- **User Presence**: See who's online and available to call
- **Call History**: Comprehensive logging of all your calls with timestamps
- **Simple User IDs**: Use any username or phone number as your identifier
- **Cross-platform**: Works on any modern web browser

### User Interface
- **Phone-like Design**: Familiar interface inspired by modern communication apps
- **Dark Theme**: Easy on the eyes with a sophisticated dark color scheme
- **Responsive Layout**: Optimized for both desktop and mobile devices
- **Material Design Icons**: Clean, recognizable iconography
- **Keyboard Shortcuts**: Quick actions with Enter (accept) and Escape (decline)

### Technical Features
- **WebRTC Signaling**: Robust signaling server for call coordination
- **ICE Candidate Handling**: Automatic NAT traversal with STUN servers
- **Connection Monitoring**: Real-time connection state tracking
- **Persistent Storage**: Local storage for user profiles and call history
- **IndexedDB Integration**: Advanced call log storage with metadata

## 🚀 Quick Start

### Prerequisites
- Python 3.8 or higher
- Modern web browser with WebRTC support (Chrome, Firefox, Safari, Edge)
- Microphone access (required for voice calls)

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd caller
   ```

2. **Set up Python virtual environment**
   ```bash
   python -m venv .zero
   .zero\Scripts\activate  # On Windows
   # or
   source .zero/bin/activate  # On macOS/Linux
   ```

3. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

4. **Start the server**
   ```bash
   python main.py
   ```

5. **Open your browser**
   Navigate to `http://localhost:8000`

## 📱 Usage

### Getting Started
1. **Set Your ID**: Click the settings icon and enter your user ID (username or phone number)
2. **Connect**: Click the connect button to go online
3. **Make a Call**: Use the floating dialer button or click on recent contacts

### Making Calls
- **Dial Pad**: Use the on-screen keypad to enter numbers
- **Recent Calls**: Click any contact in your call history
- **Direct Dial**: Enter a user ID and press Enter

### Call Controls
- **Accept Incoming**: Click "Accept" or press Enter
- **Decline Incoming**: Click "Decline" or press Escape
- **End Call**: Click the red "End Call" button
- **Minimize**: Use the minimize button during active calls

## 🏗️ Architecture

### Backend (Signaling Server)
- **Framework**: FastAPI with Uvicorn ASGI server
- **WebSocket Endpoint**: `/ws/{user_id}` for real-time signaling
- **REST API**: `/presence` for checking user online status
- **Static Files**: Serves the complete frontend application

### Frontend (Web Client)
- **HTML5**: Semantic markup with accessibility features
- **CSS3**: Modern styling with animations and responsive design
- **Vanilla JavaScript**: No frameworks, lightweight and fast
- **WebRTC API**: Native browser peer-to-peer communication
- **WebSocket API**: Real-time signaling with the server

### Communication Flow
1. **Connection**: Users connect via WebSocket with their user ID
2. **Presence**: Server tracks active connections for online status
3. **Signaling**: JSON messages coordinate WebRTC session establishment
4. **WebRTC**: Direct peer-to-peer audio stream between browsers

## 📋 API Reference

### WebSocket Endpoints

#### `/ws/{user_id}`
Real-time signaling endpoint for call coordination.

**Message Types:**
- `incoming_call`: Notify callee of incoming call
- `offer`: WebRTC session offer
- `answer`: WebRTC session answer
- `candidate`: ICE candidate for NAT traversal
- `call_cancelled`: Caller cancelled outgoing call
- `call_declined`: Callee declined incoming call

### REST Endpoints

#### `GET /presence`
Check online status of multiple users.

**Query Parameters:**
- `ids`: Comma-separated list of user IDs

**Response:**
```json
{
  "alice": true,
  "bob": false,
  "charlie": true
}
```

#### `GET /`
Serves the main application interface.

## 🛠️ Development

### Project Structure
```
caller/
├── main.py              # FastAPI signaling server
├── app.js               # Frontend JavaScript logic
├── index.html           # Main application UI
├── styles.css           # Application styling
├── requirements.txt     # Python dependencies
├── .env                 # Environment configuration
├── .zero/               # Python virtual environment
└── dump.txt            # Project analysis notes
```

### Key Files Explained

- **`main.py`**: FastAPI server with WebSocket signaling and presence API
- **`app.js`**: 860+ lines of WebRTC and UI management code
- **`index.html`**: Single-page application with phone-like interface
- **`styles.css`**: 1000+ lines of modern CSS with animations

### Running in Development
```bash
# Enable auto-reload for development
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

### Browser Compatibility
- Chrome 72+
- Firefox 65+
- Safari 12+
- Edge 79+

## 🔧 Configuration

### Environment Variables
Currently, no environment variables are required. The application runs with default settings.

### STUN Servers
The application uses Google's public STUN servers:
- `stun:stun.l.google.com:19302`
- `stun:stun1.l.google.com:19302`

## 📊 Features in Detail

### Call Management
- **Outgoing Calls**: Click to call with real-time status updates
- **Incoming Calls**: Full-screen notification with accept/decline
- **Call States**: Connecting → Connected → Ended
- **Connection Monitoring**: Automatic handling of network changes

### User Experience
- **Persistent Profile**: Your ID is remembered across sessions
- **Call History**: Detailed logs with timestamps and call types
- **Presence Indicators**: Green dots for online contacts
- **Keyboard Navigation**: Full keyboard accessibility

### Technical Robustness
- **Error Handling**: Graceful degradation on connection issues
- **Resource Management**: Proper cleanup of audio streams
- **Connection Recovery**: Handles WebRTC connection state changes
- **Cross-browser Support**: Consistent experience across browsers

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- WebRTC for enabling browser-to-browser communication
- FastAPI for the excellent Python web framework
- Material Design Icons for the beautiful icon set
- The open-source community for inspiration and tools

## 🚨 Known Issues & Roadmap

Based on the project analysis in `dump.txt`, here are the current limitations and planned improvements:

### Current Limitations
- No call duration timer display
- Cannot cancel outgoing calls while ringing
- No missed call tracking
- No ringtone for incoming calls
- No call timeout (calls ring indefinitely)
- No WebSocket auto-reconnection

### Planned Features
- [ ] Call duration timer
- [ ] Cancel outgoing call button
- [ ] Missed call notifications
- [ ] Audio alerts for incoming calls
- [ ] Call timeout (60-second limit)
- [ ] WebSocket reconnection logic
- [ ] Browser notification API integration
- [ ] Call history filtering and search
- [ ] TURN server support for complex networks

---

**Zero Call** - Making peer-to-peer voice communication simple, beautiful, and accessible through the power of modern web technologies.