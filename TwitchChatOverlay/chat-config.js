
(() => {
    const defaults = {
        fontSize: 60,
        nameSize: 65,
        fontFamily: "Love Ya Like A Sister",
        nameFont: "Love Ya Like A Sister",
        fontColor: "#ffffff",
        nameColor: "#ffffff",
        forceNameColor: false,
        outlineColor: "#000000",
        outlineSize: 2,
        rowGap: 50,
        duration: 15,
        animation: 300,
        alignment: "left",
        showBadges: true,
        showEmotes: true,
        channel: "",
        blockedUsers: "",
        hideBots: false,
        blockedPrefixes: "!",
    };

    function read(search = window.location.search) {
        const params = new URLSearchParams(search);
        const config = { ...defaults };

        for (const key of Object.keys(defaults)) {
            if (!params.has(key)) continue;

            const value = params.get(key);

            if (typeof defaults[key] === "number") {
                const number = Number(value);
                if (Number.isFinite(number)) config[key] = number;
            } else if (typeof defaults[key] === "boolean") {
                config[key] = value === "true";
            } else {
                config[key] = value;
            }
        }

        return config;
    }

    function apply(config, element = document.documentElement) {
        const root = element.style;

        root.setProperty("--main-font-family", `"${config.fontFamily}", cursive`);
        root.setProperty("--name-font-family", `"${config.nameFont}", cursive`);
        root.setProperty("--main-font-size", `${config.fontSize}px`);
        root.setProperty("--name-font-size", `${config.nameSize}px`);
        root.setProperty("--font-color", config.fontColor);
        root.setProperty("--name-font-color", config.nameColor);
        root.setProperty("--outline-color", config.outlineColor);
        root.setProperty("--outline-size", `${config.outlineSize}px`);
        root.setProperty("--row-gap", `${config.rowGap}px`);
        root.setProperty("--animation-duration", `${config.animation}ms`);
        root.setProperty("--message-duration", `${config.duration}s`);
        root.setProperty("--text-align", config.alignment);
        root.setProperty("--chat-align",
            config.alignment === "right" ? "flex-end" :
            config.alignment === "center" ? "center" : "flex-start"
        );
    }

    window.ChatOverlayConfig = {
        defaults,
        read,
        apply
    };
})();
