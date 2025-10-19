from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from typing import Dict
import uvicorn
from pathlib import Path

app = FastAPI()

# Active WebSocket connections by user_id
active_connections: Dict[str, WebSocket] = {}

@app.get("/presence")
async def presence(ids: str | None = None):
    """
    Query presence for comma-separated IDs.
    Returns a mapping of id -> online(bool).
    Example: /presence?ids=alice,bob
    """
    result: Dict[str, bool] = {}
    if not ids:
        return result
    for user_id in [x.strip() for x in ids.split(",") if x.strip()]:
        result[user_id] = user_id in active_connections
    return result

@app.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: str):
    await websocket.accept()
    active_connections[user_id] = websocket
    try:
        while True:
            # Expect JSON messages that include at least: { type, target_id, ... }
            data = await websocket.receive_json()
            target_id = data.get("target_id")
            msg_type = data.get("type")
            if target_id and msg_type and target_id in active_connections:
                # Forward signaling message to the intended peer
                target_ws = active_connections[target_id]
                await target_ws.send_json(data)
    except WebSocketDisconnect:
        # Remove connection on disconnect
        if user_id in active_connections:
            del active_connections[user_id]

# Serve static frontend - MUST BE LAST
BASE_DIR = Path(__file__).parent

@app.get("/")
async def index():
    return FileResponse(BASE_DIR / "index.html")

# Mount static files last to avoid catching API routes
app.mount("/", StaticFiles(directory=str(BASE_DIR), html=True), name="static")

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
