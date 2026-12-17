
/* =========================================
   CONFIGURATION
========================================= */

const CONFIG = {
    CLIENT_ID: "w0i2n7ljxigpchma04l0p3cxsj6n4x",

    // Must exactly match your registered Twitch redirect URL.
    REDIRECT_URI: window.location.origin + window.location.pathname,

    MESSAGE_DURATION: 15000,
    ANIMATION_DURATION: 300,

    MAX_MESSAGES: 100
};

/* =========================================
   OAUTH URL RESTORATION
========================================= */

function restoreUrlDataFromOAuthState() {

    const params = new URLSearchParams(
        window.location.hash.substring(1)
    );

    const state = params.get("state");

    if (!state) return;

    const separator = state.indexOf(".");

    if (separator === -1) return;

    const nonce = state.substring(0, separator);
    const encodedSearch = state.substring(separator + 1);

    // Verify the original authorization request.
    const expectedNonce = localStorage.getItem("oauth_state");

    if (!expectedNonce || nonce !== expectedNonce) {
        return;
    }

    try {

        // Decode the original query parameters.
        const base64 = encodedSearch
            .replace(/-/g, "+")
            .replace(/_/g, "/");

        const padded = base64 +
            "=".repeat((4 - base64.length % 4) % 4);

        const originalSearch = decodeURIComponent(
            atob(padded)
        );

        // Restore the original URL parameters.
        const url = new URL(window.location.href);

        url.search = originalSearch;

        history.replaceState(
            null,
            "",
            url.pathname + url.search + url.hash
        );

    } catch (error) {

        console.error(
            "Failed to restore original URL parameters:",
            error
        );

    }
}

restoreUrlDataFromOAuthState();

const overlaySettings = ChatOverlayConfig.read();

ChatOverlayConfig.apply(overlaySettings);

CONFIG.MESSAGE_DURATION = overlaySettings.duration * 1000;
CONFIG.ANIMATION_DURATION = overlaySettings.animation;

CONFIG.FORCENAMECOLOR = overlaySettings.forceNameColor
CONFIG.SHOW_BADGES = overlaySettings.showBadges;
CONFIG.SHOW_EMOTES = overlaySettings.showEmotes;
CONFIG.BLOCKED_USERS = (overlaySettings.blockedUsers || "")
    .split(",")
    .map(user => user.trim().replace(/^@/, "").toLowerCase())
    .filter(Boolean);

CONFIG.HIDE_BOTS = overlaySettings.hideBots === true;
CONFIG.BLOCKED_PREFIXES = (overlaySettings.blockedPrefixes || "")
    .split(",")
    .map(prefix => prefix.trim())
    .filter(Boolean);
CONFIG.CHANNEL = overlaySettings.channel;

const SCOPES = [
    "user:read:chat"
];


/* =========================================
   ELEMENTS
========================================= */

const loginScreen = document.getElementById("login-screen");
const chatScreen = document.getElementById("chat-screen");

const loginButton = document.getElementById("login-button");
const loginStatus = document.getElementById("login-status");

const chatContainer = document.getElementById("chat-container");

const badgeImages = new Map();

let accessToken = null;
let twitchUser = null;
let eventSocket = null;


/* =========================================
   AUTHENTICATION
========================================= */

function getTokenFromURL() {
    const params = new URLSearchParams(
        window.location.hash.substring(1)
    );

    return params.get("access_token");
}

function getStateFromURL() {
    const params = new URLSearchParams(
        window.location.hash.substring(1)
    );

    return params.get("state");
}

function authorizeTwitch() {

    if (
        !CONFIG.CLIENT_ID ||
        CONFIG.CLIENT_ID === "YOUR_TWITCH_CLIENT_ID"
    ) {

        loginStatus.textContent =
            "Please configure your Twitch Client ID.";

        return;
    }

    // Generate a unique authentication nonce.
    const nonce = crypto.randomUUID();

    localStorage.setItem("oauth_state", nonce);

    // Preserve the original URL query parameters.
    const encodedSearch = btoa(
        encodeURIComponent(window.location.search)
    )
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");

    // Twitch returns this exact value after authentication.
    const state = `${nonce}.${encodedSearch}`;

    const params = new URLSearchParams({

        client_id: CONFIG.CLIENT_ID,
        redirect_uri: CONFIG.REDIRECT_URI,
        response_type: "token",
        scope: SCOPES.join(" "),
        state: state

    });

    window.location.href =
        "https://id.twitch.tv/oauth2/authorize?" +
        params.toString();
}

async function validateToken(token) {
    const response = await fetch(
        "https://id.twitch.tv/oauth2/validate",
        {
            headers: {
                "Authorization": `OAuth ${token}`
            }
        }
    );

    if (!response.ok) {
        throw new Error("Invalid or expired Twitch token.");
    }

    const data = await response.json();

    if (data.client_id !== CONFIG.CLIENT_ID) {
        throw new Error("Token belongs to another application.");
    }

    if (!data.scopes.includes("user:read:chat")) {
        throw new Error("Missing user:read:chat permission.");
    }

    return data;
}


/* =========================================
   EVENTSUB CONNECTION
========================================= */


async function connectEventSub(broadcasterID) {
    updateStatus("Opening Twitch connection...");

    eventSocket = new WebSocket(
        "wss://eventsub.wss.twitch.tv/ws"
    );

    eventSocket.onopen = () => {
        console.log("EventSub WebSocket opened.");
        updateStatus("Connected to Twitch. Waiting for session...");
    };

    eventSocket.onmessage = async (event) => {
        try {
            const message = JSON.parse(event.data);

            console.log(
                "EventSub:",
                message.metadata.message_type,
                message
            );

            switch (message.metadata.message_type) {

                case "session_welcome": {
                    updateStatus("Twitch connected! Subscribing to chat...");

                    const sessionId =
                        message.payload.session.id;

                    await subscribeToChat(sessionId, broadcasterID);
                    break;
                }

                case "session_keepalive": {
                    console.log("Twitch connection healthy.");
                    break;
                }

                case "notification": {
                    if (
                        message.metadata.subscription_type ===
                        "channel.chat.message"
                    ) {
                        handleChatMessage(
                            message.payload.event
                        );
                    }
                    break;
                }

                case "session_reconnect": {
                    reconnectEventSub(
                        message.payload.session.reconnect_url
                    );
                    break;
                }

                case "revocation": {
                    throw new Error(
                        "Subscription revoked: " +
                        JSON.stringify(message.payload)
                    );
                }
            }

        } catch (error) {
            console.error("EventSub message error:", error);

            updateStatus(
                "Twitch error: " + error.message
            );
        }
    };

    eventSocket.onerror = (error) => {
        console.error("EventSub WebSocket error:", error);

        updateStatus(
            "WebSocket connection error. Check browser console."
        );
    };

    eventSocket.onclose = (event) => {
        console.warn(
            "EventSub closed:",
            event.code,
            event.reason
        );

        updateStatus(
            `Twitch disconnected (${event.code}): ${event.reason || "No reason provided"}`
        );
    };
}


async function subscribeToChat(sessionId, broadcasterID) {
    updateStatus("Requesting chat subscription...");

    const response = await fetch(
        "https://api.twitch.tv/helix/eventsub/subscriptions",
        {
            method: "POST",

            headers: {
                "Authorization": `Bearer ${accessToken}`,
                "Client-Id": CONFIG.CLIENT_ID,
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                type: "channel.chat.message",
                version: "1",

                condition: {
                    broadcaster_user_id: broadcasterID,
                    user_id: twitchUser.user_id
                },

                transport: {
                    method: "websocket",
                    session_id: sessionId
                }
            })
        }
    );

    const responseText = await response.text();

    console.log(
        "Subscription response:",
        response.status,
        responseText
    );

    if (!response.ok) {
        throw new Error(
            `Twitch API Error ${response.status}: ${responseText}`
        );
    }

    
    console.log("Chat subscription successful!");

    // Remove the entire authorization interface.
    loginScreen.remove();

    // Display the chat overlay.
    chatScreen.classList.remove("hidden");

    // Show a confirmation message.
    addMessage(
        "Twitch",
        "#b58aff",
        "Connected to Twitch chat successfully.",
        [],
        true
    );
}

function reconnectEventSub(url) {
    const oldSocket = eventSocket;

    eventSocket = new WebSocket(url);

    eventSocket.onmessage = async (event) => {
        const message = JSON.parse(event.data);

        if (message.metadata.message_type === "session_welcome") {
            // Twitch transfers the existing subscriptions
            // to the new connection during reconnect.
            console.log("EventSub reconnected.");
        } else if (message.metadata.message_type === "notification") {
            if (
                message.metadata.subscription_type ===
                "channel.chat.message"
            ) {
                handleChatMessage(message.payload.event);
            }
        }
    };

    eventSocket.onclose = () => {
        console.log("Reconnected EventSub socket closed.");
    };

    eventSocket.onerror = (error) => {
        console.error("Reconnect error:", error);
    };
}


/* =========================================
   CHAT FILTERING
========================================= */

// Recognized Twitch chatbot accounts.
const BOT_USERS = new Set([
    "nightbot",
    "streamelements",
    "streamlabs",
    "moobot",
    "fossabot",
    "wizebot",
    "botrix",
    "sery_bot",
    "soundalerts",
    "commanderroot",
    "mixitup",
    "mixitupbot",
    "natsukifomega"
]);

function shouldHideChatter(data) {

    const username = (
        data.chatter_user_login ||
        data.chatter_user_name ||
        ""
    ).toLowerCase();

    // Explicitly blocked users.
    if (CONFIG.BLOCKED_USERS.includes(username)) {
        return true;
    }

    // Recognized bots.
    if (
        CONFIG.HIDE_BOTS &&
        BOT_USERS.has(username)
    ) {
        return true;
    }

    // Block messages beginning with configured prefixes.
    const message = data.message?.text || "";

    if (
        CONFIG.BLOCKED_PREFIXES.some(prefix =>
            message.startsWith(prefix)
        )
    ) {
        return true;
    }

    return false;
}

/* =========================================
   CHAT RENDERING
========================================= */

function handleChatMessage(data) {

    // Ignore messages from filtered accounts.
    if (shouldHideChatter(data)) {
        return;
    }

    addMessage(
        data.chatter_user_name,
        data.color,
        data.message.fragments,
        data.badges || []
    );
}

function addMessage(
    username,
    color,
    fragments,
    badges = [],
    system = false
) {
    const element = document.createElement("div");

    element.className = "chat-message";

    if (system) {
        element.classList.add("system-message");
    }

    // Username
    const name = document.createElement("div");
    name.className = "username";

    // User color
    if (!CONFIG.FORCENAMECOLOR) {
        name.style.color = color
    }

    // Badges
    if (CONFIG.SHOW_BADGES) {
        const badgeContainer = document.createElement("span");
        badgeContainer.className = "badges";

        renderBadges(badgeContainer, badges);

        name.appendChild(badgeContainer);
        name.appendChild(
            document.createTextNode(username)
        );
    }

    // Message content
    const content = document.createElement("div");
    content.className = "message-content";

    if (typeof fragments === "string" || CONFIG.SHOW_EMOTES == false) {
        content.textContent = fragments;
    } else {
        renderMessageFragments(content, fragments);
    }

    element.appendChild(name);
    element.appendChild(content);

    chatContainer.appendChild(element);

    // Limit message count
    while (
        chatContainer.children.length > CONFIG.MAX_MESSAGES
    ) {
        chatContainer.firstElementChild.remove();
    }

    // Automatic removal
    setTimeout(() => {
        if (!element.isConnected) return;

        element.classList.add("removing");

        setTimeout(() => {
            element.remove();
        }, CONFIG.ANIMATION_DURATION);

    }, CONFIG.MESSAGE_DURATION);
}

/* =========================================
   STATUS
========================================= */

function updateStatus(text) {
    loginStatus.textContent = text;
}


/* =========================================
   INITIALIZATION
========================================= */

async function initialize() {
    loginButton.addEventListener("click", authorizeTwitch);

    accessToken = getTokenFromURL();

    if (!accessToken) {
        loginScreen.classList.remove("hidden");
        chatScreen.classList.add("hidden");
        return;
    }

    try {
        updateStatus("Validating Twitch credentials...");

        const receivedState = getStateFromURL();

        if (receivedState) {
            const expectedState = localStorage.getItem("oauth_state");
            const receivedNonce = receivedState.split(".")[0];

            if (!expectedState || !receivedNonce || receivedNonce !== expectedState) {
                throw new Error("OAuth state verification failed.");
            }

            localStorage.removeItem("oauth_state");

            const cleanUrl = new URL(window.location.href);
            cleanUrl.hash = `access_token=${accessToken}`;
            history.replaceState(null, "", cleanUrl.toString());
        }
        
        twitchUser = await validateToken(accessToken);

        console.log("Authenticated as:", twitchUser.login);

        const targetChannel = await resolveTargetChannel();

        updateStatus("Loading Twitch badges...");

        await loadBadgeData(targetChannel.id);

        updateStatus("Authentication successful!");

        await connectEventSub(targetChannel.id);

    } catch (error) {
        console.error(error);

        updateStatus(error.message);

        loginScreen.classList.remove("hidden");
        chatScreen.classList.add("hidden");
    }
}


/* =========================================
   TWITCH BADGE DATA
========================================= */

async function fetchBadgeSet(url) {
    const response = await fetch(url, {
        headers: {
            "Authorization": `Bearer ${accessToken}`,
            "Client-Id": CONFIG.CLIENT_ID
        }
    });

    if (!response.ok) {
        throw new Error(
            `Badge API error ${response.status}`
        );
    }

    const result = await response.json();

    for (const set of result.data) {
        for (const version of set.versions) {
            const image =
                version.image_url_2x ||
                version.image_url_1x;

            if (image) {
                badgeImages.set(
                    `${set.set_id}:${version.id}`,
                    {
                        url: image,
                        title: version.title ||
                            set.set_id
                    }
                );
            }
        }
    }
}

async function loadBadgeData(broadcasterID) {
    const globalBadges =
        "https://api.twitch.tv/helix/chat/badges/global";

    const channelBadges =
        "https://api.twitch.tv/helix/chat/badges" +
        `?broadcaster_id=${broadcasterID}`;

    const results = await Promise.allSettled([
        fetchBadgeSet(globalBadges),
        fetchBadgeSet(channelBadges)
    ]);

    results.forEach((result) => {
        if (result.status === "rejected") {
            console.warn(
                "Could not load badge set:",
                result.reason
            );
        }
    });

    console.log(
        `Loaded ${badgeImages.size} Twitch badges.`
    );
}

function renderBadges(container, badges = []) {
    for (const badge of badges) {
        const key = `${badge.set_id}:${badge.id}`;
        const data = badgeImages.get(key);

        if (!data) {
            continue;
        }

        const img = document.createElement("img");

        img.className = "badge";
        img.src = data.url;
        img.alt = data.title;
        img.title = data.title;

        container.appendChild(img);
    }
}


/* =========================================
   TWITCH EMOTE RENDERING
========================================= */

function createEmote(fragment) {
    const emote = fragment.emote;

    const img = document.createElement("img");

    const formats = emote.format || [];

    // Prefer animated versions when available.
    const format = formats.includes("animated")
        ? "animated"
        : "static";

    img.className = "chat-emote";

    img.src =
        `https://static-cdn.jtvnw.net/emoticons/v2/` +
        `${encodeURIComponent(emote.id)}/` +
        `${format}/dark/2.0`;

    img.alt = fragment.text;
    img.title = fragment.text;

    // If an image fails, show its original text.
    img.onerror = () => {
        img.replaceWith(
            document.createTextNode(fragment.text)
        );
    };

    return img;
}

function renderMessageFragments(container, fragments) {
    if (!Array.isArray(fragments)) {
        return;
    }

    for (const fragment of fragments) {

        if (
            fragment.type === "emote" &&
            fragment.emote
        ) {
            container.appendChild(
                createEmote(fragment)
            );

        } else {
            // Text, mentions, and cheermotes retain
            // their original text representation.
            container.appendChild(
                document.createTextNode(fragment.text || "")
            );
        }
    }
}

async function resolveTargetChannel() {
    const channel = CONFIG.CHANNEL?.trim() || twitchUser.login;

    const response = await fetch(
        `https://api.twitch.tv/helix/users?login=${encodeURIComponent(channel)}`,
        {
            headers: {
                "Authorization": `Bearer ${accessToken}`,
                "Client-Id": CONFIG.CLIENT_ID
            }
        }
    );

    if (!response.ok) {
        throw new Error(`Unable to find Twitch channel "${channel}".`);
    }

    const result = await response.json();
    const broadcaster = result.data?.[0];

    if (!broadcaster) {
        throw new Error(`Twitch channel "${channel}" does not exist.`);
    }

    return broadcaster;
}

initialize();
