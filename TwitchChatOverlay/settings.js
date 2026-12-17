
const config = ChatOverlayConfig.read();
const controls = Object.keys(ChatOverlayConfig.defaults);

const previewFrame = document.getElementById("preview-frame");
const previewStage = document.getElementById("preview-stage");
const urlOutput = document.getElementById("generated-url");
const urlStatus = document.getElementById("url-status");
const safeStatus = document.getElementById("safe-status");

const customCssEditor = document.getElementById("custom-css");
const cssStatus = document.getElementById("css-status");

const CUSTOM_CSS_STORAGE_KEY = "twitch-chat-overlay-custom-css";

let accessTokenFragment = "";
let previewDocument = null;
let previewContainer = null;

// =========================================
// SETTINGS CONTROLS
// =========================================

function getControlValue(key) {
    const element = document.getElementById(key);
    if (!element) return config[key];

    if (element.type === "checkbox") return element.checked;
    if (element.type === "number") return Number(element.value);

    return element.value;
}

function readControls() {
    for (const key of controls) {
        config[key] = getControlValue(key);
    }

    return config;
}

function populateControls() {
    for (const key of controls) {
        const element = document.getElementById(key);
        if (!element) continue;

        if (element.type === "checkbox") {
            element.checked = config[key];
        } else {
            element.value = config[key];
        }
    }
}


// =========================================
// PREVIEW INITIALIZATION
// =========================================

function initializePreview() {
    const baseUrl = new URL(".", window.location.href).href;

    previewFrame.srcdoc = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <base href="${baseUrl}">
    <link rel="stylesheet" href="style.css">

    <style>
        html, body {
            width: 100%;
            height: 100%;
            margin: 0;
            padding: 0;
            overflow: hidden;
            background: transparent;
        }

        #chat-container {
            width: 100%;
            height: 100%;
            overflow: hidden;
        }

        .badge-preview {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 1.2em;
            height: 1.2em;
            border-radius: 3px;
            margin-right: 3px;
            font-family: Arial, sans-serif;
            font-size: 0.65em;
            font-weight: bold;
            color: white;
            vertical-align: middle;
            -webkit-text-stroke: 0;
        }

        .badge-vip {
            background: #9147ff;
        }

        .badge-mod {
            background: #00ad03;
        }

        .badge-sub {
            background: #e9a52a;
        }
    </style>
</head>
<body>
    <div id="chat-container"></div>
</body>
</html>`;

    previewFrame.addEventListener("load", () => {
        previewDocument = previewFrame.contentDocument;
        previewContainer = previewDocument?.getElementById("chat-container");

        renderPreview();
    }, { once: true });
}


// =========================================
// CUSTOM CSS
// =========================================

function loadCustomCss() {
    const savedCss = localStorage.getItem(CUSTOM_CSS_STORAGE_KEY) || "";

    customCssEditor.value = savedCss;
}

function saveCustomCss() {
    const css = customCssEditor.value;

    localStorage.setItem(CUSTOM_CSS_STORAGE_KEY, css);

    applyCustomCss();
}

function applyCustomCss() {
    if (!previewDocument) return;

    let style = previewDocument.getElementById("user-custom-css");

    if (!style) {
        style = previewDocument.createElement("style");
        style.id = "user-custom-css";
        previewDocument.head.appendChild(style);
    }

    style.textContent = customCssEditor.value;
}

async function selectPreset(name) {
    if (!name || typeof name !== "string") return;

    const safeName = encodeURIComponent(name.trim());
    const url = `presets/${safeName}.css`;
    const label = `${name.charAt(0).toUpperCase() + name.slice(1)} preset`;

    cssStatus.textContent = `Loading ${label.toLowerCase()}...`;

    try {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const cssText = await response.text();
        customCssEditor.value = cssText;

        saveCustomCss();

        cssStatus.textContent = `${label} loaded.`;
    } catch (error) {
        console.error(`Failed to load preset "${name}" from ${url}:`, error);
        cssStatus.textContent = `Failed to load ${label.toLowerCase()}.`;
    }
}

async function copyCustomCss() {
    const css = customCssEditor.value;

    try {
        await navigator.clipboard.writeText(css);
        cssStatus.textContent = "CSS copied to clipboard.";
    } catch {
        customCssEditor.focus();
        customCssEditor.select();

        cssStatus.textContent =
            "Unable to copy automatically. Press Ctrl+C to copy.";
    }
}

function clearCustomCss() {
    customCssEditor.value = "";
    saveCustomCss();

    cssStatus.textContent = "";
}


// =========================================
// PREVIEW RENDERING
// =========================================

function applyPreviewAlignment() {
    if (!previewContainer) return;

    const alignment = config.alignment;

    previewContainer.style.alignItems =
        alignment === "right" ? "flex-end" :
        alignment === "center" ? "center" :
        "flex-start";

    previewContainer.style.setProperty(
        "--message-align",
        alignment === "right" ? "flex-end" :
        alignment === "center" ? "center" :
        "flex-start"
    );
}

function makePreviewMessage(username, message, badges = [], system = false) {
    const doc = previewDocument;

    const wrapper = doc.createElement("div");
    wrapper.className = "chat-message";

    if (system) {
        wrapper.classList.add("system-message");
    }

    const name = doc.createElement("div");
    name.className = "username";

    let color = config.nameColor 
    if (!config.forceNameColor) {
        color = "#" + Math.floor(Math.random() * 0x1000000).toString(16).padStart(6, "0")
        name.style.color = color;
    }
    doc.documentElement.style.setProperty("--latest-user-color", color)
    wrapper.style.setProperty("--user-color", color)

    const badgeContainer = doc.createElement("span");
    badgeContainer.className = "badges";

    for (const badge of badges) {
        const badgeElement = doc.createElement("span");

        badgeElement.className =
            `badge badge-preview ${badge.className}`;

        badgeElement.textContent = badge.text;

        badgeContainer.appendChild(badgeElement);
    }

    if (badges.length) {
        name.appendChild(badgeContainer);
    }

    name.appendChild(doc.createTextNode(username));

    const content = doc.createElement("div");
    content.className = "message-content";

    for (const part of message) {
        if (part.type === "emote") {
            if (config.showEmotes) {
                const image = doc.createElement("img");

                image.className = "chat-emote";
                image.src = part.url;
                image.alt = part.alt;

                content.appendChild(image);
            } else {
                content.appendChild(doc.createTextNode(part.alt));
            }
        } else {
            content.appendChild(doc.createTextNode(part.text));
        }
    }

    wrapper.append(name, content);

    return wrapper;
}

function renderPreview() {
    readControls();

    if (!previewDocument || !previewContainer) return;

    ChatOverlayConfig.apply(config, previewContainer);

    applyPreviewAlignment();
    applyCustomCss();

    previewContainer.replaceChildren();

    const messages = [
        {
            username: "ExampleViewer",
            badges: [],
            message: [
                { type: "text", text: "This is a regular chat message! " },
                { type: "text", text: "Hello there 👋" }
            ]
        },
        {
            username: "ExampleVIP",
            badges: [
                { text: "V", className: "badge-vip" }
            ],
            message: [
                { type: "text", text: "The emotes should look like this " },
                {
                    type: "emote",
                    alt: "Kappa",
                    url: "https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0"
                },
                { type: "text", text: " Kappa!" }
            ]
        },
        {
            username: "ExampleModerator",
            badges: [
                { text: "M", className: "badge-mod" },
                { text: "S", className: "badge-sub" }
            ],
            message: [
                { type: "text", text: "Welcome everyone! 🎉✨" }
            ]
        },
        {
            username: "AnotherViewer",
            badges: [],
            message: [
                {
                    type: "text",
                    text: "You can change the font, colors, sizing, spacing, backgrounds, borders, and almost anything else with custom CSS."
                }
            ]
        },
        {
            username: "ExampleViewer",
            badges: [],
            message: [
                {
                    type: "text",
                    text: "This is a longer message to demonstrate how your layout handles wrapping when someone sends a message that takes up more than one line in the available chat space."
                }
            ]
        }
    ];

    for (const item of messages) {
        previewContainer.appendChild(
            makePreviewMessage(
                item.username,
                item.message,
                config.showBadges ? item.badges : []
            )
        );
    }

    previewContainer.appendChild(
        makePreviewMessage(
            "Twitch",
            [
                {
                    type: "text",
                    text: "Connected to Twitch chat successfully."
                }
            ],
            [],
            true
        )
    );
}


// =========================================
// TWITCH AUTHORIZATION TOKEN
// =========================================

function readTokenFromUrl(value) {
    try {
        const url = new URL(value);
        const fragment = new URLSearchParams(url.hash.slice(1));

        const token = fragment.get("access_token");
        if (!token) return false;

        accessTokenFragment =
            `#access_token=${encodeURIComponent(token)}`;

        return true;
    } catch {
        return false;
    }
}

function readCurrentPageToken() {
    const fragment =
        new URLSearchParams(window.location.hash.slice(1));

    const token = fragment.get("access_token");

    if (token) {
        accessTokenFragment =
            `#access_token=${encodeURIComponent(token)}`;
    }
}


// =========================================
// OVERLAY URL
// =========================================

function generateUrl() {
    readControls();

    const overlayUrl =
        new URL("index.html", window.location.href);

    for (const key of controls) {
        overlayUrl.searchParams.set(key, String(config[key]));
    }

    overlayUrl.hash = accessTokenFragment;

    if (accessTokenFragment == null || accessTokenFragment == "") {
        safeStatus.textContent = "This URL is safe for sharing and only contains configuration data.";
    } else {
        safeStatus.textContent =  "This URL is NOT safe to share! Keep this private and don't let anyone see it!";
    }

    urlOutput.value = overlayUrl.toString();
    urlStatus.textContent = "Overlay URL generated.";
}

function copyUrl() {
    if (!urlOutput.value) generateUrl();

    navigator.clipboard.writeText(urlOutput.value)
        .then(() => {
            urlStatus.textContent = "URL copied to clipboard.";
        })
        .catch(() => {
            urlOutput.focus();
            urlOutput.select();

            urlStatus.textContent =
                "Select and copy the URL manually.";
        });
}

function openOverlay() {
    if (!urlOutput.value) generateUrl();

    window.open(urlOutput.value, "_blank");
}


// =========================================
// PREVIEW ANIMATION
// =========================================

function replayAnimation() {
    if (!previewContainer) return;

    const messages = [
        ...previewContainer.querySelectorAll(".chat-message")
    ];

    for (const message of messages) {
        message.style.animation = "none";

        void message.offsetWidth;

        message.style.animation = "";
    }
}


// =========================================
// IMPORT AUTHORIZED URL
// =========================================

function importAuthorizedUrl() {
    const input = document.getElementById("authorized-url");
    const value = input.value.trim();

    if (!value) return;

    if (!readTokenFromUrl(value)) {
        urlStatus.textContent =
            "That URL does not contain an access token.";

        return;
    }

    try {
        const imported = new URL(value);

        for (const key of controls) {
            if (!imported.searchParams.has(key)) continue;

            const element = document.getElementById(key);
            const raw = imported.searchParams.get(key);

            if (!element) continue;

            if (element.type === "checkbox") {
                element.checked = raw === "true";
            } else {
                element.value = raw;
            }
        }

        renderPreview();

        urlStatus.textContent =
            "Imported settings and authorization token.";
    } catch {
        urlStatus.textContent =
            "Unable to read that overlay URL.";
    }
}


// =========================================
// EVENT LISTENERS
// =========================================

for (const key of controls) {
    const element = document.getElementById(key);

    if (!element) continue;

    element.addEventListener("input", renderPreview);
    element.addEventListener("change", renderPreview);
}

document.getElementById("authorized-url")
    .addEventListener("change", importAuthorizedUrl);

document.getElementById("generate-button")
    .addEventListener("click", generateUrl);

document.getElementById("copy-button")
    .addEventListener("click", copyUrl);

document.getElementById("open-button")
    .addEventListener("click", openOverlay);

document.getElementById("animate-button")
    .addEventListener("click", replayAnimation);

document.getElementById("transparent-preview")
    .addEventListener("change", event => {
        previewStage.classList.toggle(
            "opaque-preview",
            !event.target.checked
        );
    });

customCssEditor.addEventListener("input", () => {
    saveCustomCss();
    cssStatus.textContent = "Preview updated.";
});

document.querySelectorAll("[data-preset]").forEach(button => {
    button.addEventListener("click", () => {
        selectPreset(button.dataset.preset);
    });
});

document.getElementById("copy-css-button")
    .addEventListener("click", copyCustomCss);

document.getElementById("clear-css-button")
    .addEventListener("click", clearCustomCss);


// =========================================
// INITIALIZATION
// =========================================

readCurrentPageToken();
populateControls();
loadCustomCss();

initializePreview();

generateUrl();
