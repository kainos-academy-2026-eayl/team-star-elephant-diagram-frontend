import { initInteractiveWaves } from "./waves";

const slides = Array.from(document.querySelectorAll<HTMLElement>(".slide"));
const previous = document.querySelector<HTMLButtonElement>("#previous");
const next = document.querySelector<HTMLButtonElement>("#next");
const picker = document.querySelector<HTMLSelectElement>("#slide-select");
const position = document.querySelector<HTMLElement>("#position");
const progress = document.querySelector<HTMLProgressElement>("#progress");
const notes = document.querySelector<HTMLElement>("#notes");
const nextTitle = document.querySelector<HTMLElement>("#next-title");
const presenterLink =
	document.querySelector<HTMLAnchorElement>("#presenter-link");
const audienceLink =
	document.querySelector<HTMLAnchorElement>("#audience-link");
const presenterPanel = document.querySelector<HTMLElement>("#presenter-panel");
const status = document.querySelector<HTMLElement>("#status");
const timer = document.querySelector<HTMLElement>("#timer");
const presenter = new URLSearchParams(location.search).get("presenter") === "1";
const channel =
	"BroadcastChannel" in globalThis
		? new BroadcastChannel(`star-elephant:${location.pathname}`)
		: null;

let index = 0;
let fragment = 0;
let started = Date.now();

function fragmentCount(slide: HTMLElement): number {
	return slide.querySelectorAll("[data-fragment]").length;
}

function hashFor(slide: number, step = 0): string {
	return `#slide-${slide + 1}.${step}`;
}

function render(): void {
	const match = /^#slide-(\d+)(?:\.(\d+))?$/.exec(location.hash);
	const requestedIndex = match ? Number(match[1]) - 1 : 0;
	index = Math.max(0, Math.min(slides.length - 1, requestedIndex));
	const current = slides[index];
	if (!current) throw new Error("The presentation has no slides.");
	fragment = Math.max(
		0,
		Math.min(fragmentCount(current), match ? Number(match[2] ?? 0) : 0),
	);
	const canonicalHash = hashFor(index, fragment);
	if (location.hash !== canonicalHash) {
		history.replaceState(null, "", canonicalHash);
	}

	for (const [slideIndex, slide] of slides.entries()) {
		slide.hidden = slideIndex !== index;
		if (slide.hidden) {
			for (const video of slide.querySelectorAll("video")) {
				video.pause();
			}
		}
		for (const element of slide.querySelectorAll<HTMLElement>(
			"[data-fragment]",
		)) {
			const revealed = Number(element.dataset.fragment) <= fragment;
			element.classList.toggle("unrevealed", !revealed);
			element.setAttribute("aria-hidden", String(!revealed));
		}
	}

	if (previous) previous.disabled = index === 0 && fragment === 0;
	if (next)
		next.disabled =
			index === slides.length - 1 && fragment === fragmentCount(current);
	if (picker) picker.value = String(index);
	if (position)
		position.textContent = `${index + 1} / ${slides.length}${fragmentCount(current) ? ` · reveal ${fragment} / ${fragmentCount(current)}` : ""}`;
	if (progress) progress.value = index + 1;
	if (notes) {
		const content = current.querySelector(".speaker-notes");
		notes.replaceChildren(
			...(content
				? Array.from(content.childNodes, (node) => node.cloneNode(true))
				: []),
		);
	}
	if (nextTitle)
		nextTitle.textContent =
			slides[index + 1]?.getAttribute("aria-label") ?? "End of presentation";
	if (presenterLink) presenterLink.href = `?presenter=1${canonicalHash}`;
	if (audienceLink) audienceLink.href = `${location.pathname}${canonicalHash}`;
	document.title = `${index + 1}. ${current.getAttribute("aria-label")} | Star Elephant`;
	channel?.postMessage(canonicalHash);
}

function move(direction: 1 | -1): void {
	const current = slides[index];
	if (!current) return;
	if (direction === 1) {
		if (fragment < fragmentCount(current)) {
			location.hash = hashFor(index, fragment + 1);
		} else if (index < slides.length - 1) {
			location.hash = hashFor(index + 1);
		}
	} else if (fragment > 0) {
		location.hash = hashFor(index, fragment - 1);
	} else if (index > 0) {
		const preceding = slides[index - 1];
		if (preceding) location.hash = hashFor(index - 1, fragmentCount(preceding));
	}
}

type FullscreenDoc = Document & {
	webkitFullscreenElement?: Element | null;
	webkitExitFullscreen?: () => Promise<void> | void;
};
type FullscreenEl = HTMLElement & {
	webkitRequestFullscreen?: () => Promise<void> | void;
};

function currentFullscreenElement(): Element | null {
	return (
		document.fullscreenElement ??
		(document as FullscreenDoc).webkitFullscreenElement ??
		null
	);
}

async function fullscreen(): Promise<void> {
	try {
		const doc = document as FullscreenDoc;
		const root = document.documentElement as FullscreenEl;
		if (currentFullscreenElement()) {
			if (document.exitFullscreen) await document.exitFullscreen();
			else await doc.webkitExitFullscreen?.();
		} else if (root.requestFullscreen) {
			await root.requestFullscreen();
		} else if (root.webkitRequestFullscreen) {
			await root.webkitRequestFullscreen();
		}
	} catch (error) {
		if (status)
			status.textContent = `Fullscreen could not be opened: ${error instanceof Error ? error.message : String(error)}. Use your browser's fullscreen command instead.`;
	}
}

document.body.classList.add("enhanced");
document.body.classList.toggle("presenter", presenter);
initInteractiveWaves();
if (presenterPanel) presenterPanel.hidden = !presenter;
if (presenterLink) presenterLink.hidden = presenter;
if (audienceLink) audienceLink.hidden = !presenter;
if (!channel && status)
	status.textContent =
		"This browser does not support synchronised presenter windows. Navigation still works in this window.";

previous?.addEventListener("click", () => move(-1));
next?.addEventListener("click", () => move(1));
picker?.addEventListener("change", () => {
	location.hash = hashFor(Number(picker.value));
});
document.querySelector("#fullscreen")?.addEventListener("click", fullscreen);
document.querySelector("#reset-timer")?.addEventListener("click", () => {
	started = Date.now();
	updateTimer();
});
window.addEventListener("hashchange", render);
function syncFullscreenClass(): void {
	const fsEl = currentFullscreenElement();
	document.body.classList.toggle(
		"is-fullscreen",
		fsEl === document.documentElement,
	);
}
document.addEventListener("fullscreenchange", syncFullscreenClass);
document.addEventListener("webkitfullscreenchange", syncFullscreenClass);
document.addEventListener("keydown", (event) => {
	if (
		event.altKey ||
		event.ctrlKey ||
		event.metaKey ||
		(event.target instanceof HTMLElement &&
			event.target.closest(
				"button, a, input, select, textarea, video, [contenteditable]",
			))
	)
		return;
	switch (event.key) {
		case "ArrowRight":
		case "ArrowDown":
		case "PageDown":
			event.preventDefault();
			move(1);
			break;
		case " ":
			event.preventDefault();
			move(event.shiftKey ? -1 : 1);
			break;
		case "ArrowLeft":
		case "ArrowUp":
		case "PageUp":
			event.preventDefault();
			move(-1);
			break;
		case "Home":
			event.preventDefault();
			location.hash = hashFor(0);
			break;
		case "End":
			event.preventDefault();
			location.hash = hashFor(slides.length - 1);
			break;
		case "f":
		case "F":
			event.preventDefault();
			void fullscreen();
			break;
	}
});
if (channel)
	channel.onmessage = (event: MessageEvent<unknown>) => {
		if (
			typeof event.data === "string" &&
			/^#slide-\d+\.\d+$/.test(event.data) &&
			event.data !== location.hash
		)
			location.hash = event.data;
	};

function updateTimer(): void {
	const seconds = Math.floor((Date.now() - started) / 1000);
	if (timer)
		timer.textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
if (presenter) window.setInterval(updateTimer, 1000);
render();
