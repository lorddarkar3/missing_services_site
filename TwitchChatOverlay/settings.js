
const config = ChatOverlayConfig.read();
const controls = Object.keys(ChatOverlayConfig.defaults);

const preview = document.getElementById("preview-chat-container");
const previewStage = document.getElementById("preview-stage");
const urlOutput = document.getElementById("generated-url");
const urlStatus = document.getElementById("url-status");

let accessTokenFragment = "";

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

function applyPreviewAlignment() {
    const alignment = config.alignment;
    const container = preview;

    container.style.alignItems =
        alignment === "right" ? "flex-end" :
        alignment === "center" ? "center" : "flex-start";

    container.style.setProperty(
        "--message-align",
        alignment === "right" ? "flex-end" :
        alignment === "center" ? "center" : "flex-start"
    );
}

function makePreviewMessage(username, message, badges = [], system = false) {
    const wrapper = document.createElement("div");
    wrapper.className = "chat-message";

    if (system) wrapper.classList.add("system-message");

    const name = document.createElement("div");
    name.className = "username";
    if (!config.forceNameColor) {
        name.style.color = '#' + Math.floor(Math.random() * 0x1000000).toString(16).padStart(6, '0');
    }

    const badgeContainer = document.createElement("span");
    badgeContainer.className = "badges";

    for (const badge of badges) {
        const badgeElement = document.createElement("span");
        badgeElement.className = `badge-preview ${badge.className}`;
        badgeElement.textContent = badge.text;
        badgeContainer.appendChild(badgeElement);
    }

    if (badges.length) name.appendChild(badgeContainer);

    name.appendChild(document.createTextNode(username));

    const content = document.createElement("div");
    content.className = "message-content";

    for (const part of message) {
        if (part.type === "emote") {
            if (config.showEmotes) {
                const image = document.createElement("img");
                image.className = "chat-emote";
                image.src = part.url;
                image.alt = part.alt;
                content.appendChild(image);
            } else {
                content.appendChild(document.createTextNode(part.alt));
            }
        } else {
            content.appendChild(document.createTextNode(part.text));
        }
    }

    wrapper.append(name, content);
    return wrapper;
}

function renderPreview() {
    readControls();

    ChatOverlayConfig.apply(config, preview);
    applyPreviewAlignment();

    preview.replaceChildren();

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
            badges: [{ text: "V", className: "badge-vip" }],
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
                { type: "text", text: "You can change the font, colors, sizing, and spacing." }
            ]
        }
    ];

    for (const item of messages) {
        preview.appendChild(
            makePreviewMessage(
                item.username,
                item.message,
                config.showBadges ? item.badges : []
            )
        );
    }
}

function readTokenFromUrl(value) {
    try {
        const url = new URL(value);
        const fragment = new URLSearchParams(url.hash.slice(1));

        const token = fragment.get("access_token");
        if (!token) return false;

        accessTokenFragment = `#access_token=${encodeURIComponent(token)}`;
        return true;
    } catch {
        return false;
    }
}

function readCurrentPageToken() {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const token = fragment.get("access_token");

    if (token) {
        accessTokenFragment = `#access_token=${encodeURIComponent(token)}`;
    }
}

function generateUrl() {
    readControls();

    const overlayUrl = new URL("index.html", window.location.href);

    for (const key of controls) {
        overlayUrl.searchParams.set(key, String(config[key]));
    }

    overlayUrl.hash = accessTokenFragment;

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
            urlStatus.textContent = "Select and copy the URL manually.";
        });
}

function openOverlay() {
    if (!urlOutput.value) generateUrl();
    window.open(urlOutput.value, "_blank");
}

function replayAnimation() {
    const messages = [...preview.querySelectorAll(".chat-message")];

    for (const message of messages) {
        message.style.animation = "none";
        void message.offsetWidth;
        message.style.animation = "";
    }
}

function importAuthorizedUrl() {
    const input = document.getElementById("authorized-url");
    const value = input.value.trim();

    if (!value) return;

    if (!readTokenFromUrl(value)) {
        urlStatus.textContent = "That URL does not contain an access token.";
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
        urlStatus.textContent = "Imported settings and authorization token.";
    } catch {
        urlStatus.textContent = "Unable to read that overlay URL.";
    }
}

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

readCurrentPageToken();
populateControls();
renderPreview();
generateUrl();
