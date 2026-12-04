type WaveKind = "hero" | "corner";

interface WaveInstance {
	svg: SVGSVGElement;
	slide: HTMLElement;
	kind: WaveKind;
	strands: SVGPathElement[][];
	baseStrokes: string[];
	baseOpacities: number[];
	baseWidths: number[];
	energy: Float32Array;
}

const HERO_CHORD = ["#a5f282", "#7be0c3", "#9cc2ff", "#d7f5c6"];
const CORNER_CHORD = ["#283583", "#2f6b57", "#61a83f", "#3a6ea5"];

function buildHeroPath(
	index: number,
	wave: number,
	dx: number,
	dy: number,
	parallaxX: number,
	parallaxY: number,
): string {
	const offset = index * 6;
	const w = wave * 42;
	const c1x = 565 + offset + w * 0.9 + dx * 0.85 + parallaxX * 16;
	const c1y = 435 + offset + w * 0.85 + dy * 0.85 + parallaxY * 14;
	const c2x = 1020 - offset - w * 0.95 + dx * 0.95 - parallaxX * 14;
	const c2y = 650 - offset - w * 0.9 + dy * 0.95 + parallaxY * 14;
	const midX = 1018 + offset + w * 0.55 + dx * 0.65 + parallaxX * 10;
	const midY = 192 - offset + w * 0.65 + dy * 0.75 + parallaxY * 12;
	const s1x = 1172 + offset - w * 0.55 + dx * 0.5 - parallaxX * 10;
	const s1y = 75 + offset + w * 0.9 + dy * 0.65 + parallaxY * 10;
	return `M ${650 + offset} 790 C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${midX.toFixed(1)} ${midY.toFixed(1)} S ${s1x.toFixed(1)} ${s1y.toFixed(1)}, ${1440 + offset} 580`;
}

function buildCornerPath(
	index: number,
	wave: number,
	dx: number,
	dy: number,
	parallaxX: number,
	parallaxY: number,
): string {
	const offset = index * 5.5;
	const w = wave * 38;
	const c1x = 955 + offset + w * 0.95 + dx * 0.8 + parallaxX * 12;
	const c1y = 158 + offset + w * 1.15 + dy * 0.85 + parallaxY * 10;
	const c2x = 1150 - offset - w * 0.95 + dx * 0.85 - parallaxX * 10;
	const c2y = 102 + offset + w * 1.2 + dy * 0.85 + parallaxY * 10;
	const endY = 276 + offset + w * 0.55 + dy * 0.35;
	return `M ${880 + offset} -60 C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${1435 + offset} ${endY.toFixed(1)}`;
}

export function initInteractiveWaves(): void {
	if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

	const instances: WaveInstance[] = [];
	for (const svg of document.querySelectorAll<SVGSVGElement>(
		"svg[data-wave]",
	)) {
		const kind = svg.dataset.wave as WaveKind | undefined;
		const slide = svg.closest<HTMLElement>(".slide");
		if (!kind || !slide) continue;
		const map = new Map<number, SVGPathElement[]>();
		for (const path of svg.querySelectorAll<SVGPathElement>(
			"path[data-strand]",
		)) {
			const idx = Number(path.dataset.strand);
			const group = map.get(idx);
			if (group) group.push(path);
			else map.set(idx, [path]);
		}
		const strands = Array.from(map.entries())
			.sort((a, b) => a[0] - b[0])
			.map(([, group]) => group);
		if (strands.length > 0) {
			const baseStrokes = strands.map(
				(g) => g[0]?.getAttribute("stroke") ?? "#ffffff",
			);
			const baseOpacities = strands.map((g) =>
				Number(g[0]?.getAttribute("opacity") ?? 0.15),
			);
			const baseWidths = strands.map((g) =>
				Number(g[0]?.getAttribute("stroke-width") ?? 1),
			);
			instances.push({
				svg,
				slide,
				kind,
				strands,
				baseStrokes,
				baseOpacities,
				baseWidths,
				energy: new Float32Array(strands.length),
			});
		}
	}
	if (instances.length === 0) return;

	let targetX = 680;
	let targetY = 382;
	let targetActive = 0;
	let mx = 680;
	let my = 382;
	let active = 0;
	let vx = 0;
	let vy = 0;
	let lastClientX = 0;
	let lastClientY = 0;
	let hasPointer = false;

	document.addEventListener(
		"pointermove",
		(event) => {
			const current = instances.find((item) => !item.slide.hidden);
			if (!current) return;
			const rect = current.svg.getBoundingClientRect();
			if (rect.width <= 0 || rect.height <= 0) return;
			const inside =
				event.clientX >= rect.left &&
				event.clientX <= rect.right &&
				event.clientY >= rect.top &&
				event.clientY <= rect.bottom;
			if (!inside) {
				targetActive = 0;
				hasPointer = false;
				return;
			}
			const nextX = ((event.clientX - rect.left) / rect.width) * 1360;
			const nextY = ((event.clientY - rect.top) / rect.height) * 765;
			if (hasPointer) {
				const rawVx = event.clientX - lastClientX;
				const rawVy = event.clientY - lastClientY;
				vx = Math.max(-40, Math.min(40, vx + rawVx * 0.45));
				vy = Math.max(-40, Math.min(40, vy + rawVy * 0.45));
			}
			lastClientX = event.clientX;
			lastClientY = event.clientY;
			hasPointer = true;
			targetX = nextX;
			targetY = nextY;
			targetActive = 1;
		},
		{ passive: true },
	);

	document.addEventListener("pointerleave", () => {
		targetActive = 0;
		hasPointer = false;
	});

	const start = performance.now();

	function frame(now: number): void {
		const t = (now - start) * 0.001;
		mx += (targetX - mx) * 0.09;
		my += (targetY - my) * 0.09;
		active += (targetActive - active) * 0.07;
		vx *= 0.88;
		vy *= 0.88;

		const current = instances.find((item) => !item.slide.hidden);
		if (current) {
			const parallaxX = ((mx / 1360) * 2 - 1) * active;
			const parallaxY = ((my / 765) * 2 - 1) * active;
			const isHero = current.kind === "hero";
			const radius = isHero ? 360 : 310;
			const twoSigmaSq = 2 * radius * radius;
			const pushStrength = isHero ? 88 : 64;

			const palette = isHero ? HERO_CHORD : CORNER_CHORD;
			const pointerSpeed = Math.hypot(vx, vy);

			for (let i = 0; i < current.strands.length; i++) {
				const sx = isHero ? 980 + i * 5 : 1120 + i * 5;
				const sy = isHero ? 390 - i * 3 : 140 + i * 4.5;
				const diffX = sx - mx;
				const diffY = sy - my;
				const distSq = diffX * diffX + diffY * diffY;
				const falloff = Math.exp(-distSq / twoSigmaSq) * active;

				// Pluck energy: spikes when the cursor sweeps across a strand, then rings out.
				const pluck = falloff * Math.min(1, pointerSpeed * 0.045);
				const nextEnergy = Math.min(
					1,
					Math.max(current.energy[i] ?? 0, pluck) * 0.945,
				);
				current.energy[i] = nextEnergy < 0.008 ? 0 : nextEnergy;

				const vib = Math.sin(t * 20 - i * 0.9) * nextEnergy * 0.24;
				const wave = Math.sin(t * 1.15 - i * 0.15) + vib;
				const dist = Math.sqrt(distSq) || 1;
				const dx =
					(diffX / dist) * pushStrength * falloff + vx * 1.35 * falloff;
				const dy =
					(diffY / dist) * pushStrength * falloff + vy * 1.35 * falloff;

				const d = isHero
					? buildHeroPath(i, wave, dx, dy, parallaxX, parallaxY)
					: buildCornerPath(i, wave, dx, dy, parallaxX, parallaxY);

				const group = current.strands[i];
				if (group) {
					const basePath = group[0];
					if (basePath) {
						if (nextEnergy > 0.04) {
							const chordColour =
								palette[i % palette.length] ?? current.baseStrokes[i] ?? "#fff";
							const boost = isHero ? 0.55 : 0.34;
							basePath.setAttribute("stroke", chordColour);
							basePath.setAttribute(
								"opacity",
								Math.min(
									0.85,
									(current.baseOpacities[i] ?? 0.13) + nextEnergy * boost,
								).toFixed(2),
							);
							basePath.setAttribute(
								"stroke-width",
								((current.baseWidths[i] ?? 1) + nextEnergy * 1.15).toFixed(2),
							);
						} else {
							basePath.setAttribute("stroke", current.baseStrokes[i] ?? "#fff");
							basePath.setAttribute(
								"opacity",
								String(current.baseOpacities[i] ?? 0.13),
							);
							basePath.setAttribute(
								"stroke-width",
								String(current.baseWidths[i] ?? 1),
							);
						}
					}
					for (const path of group) {
						path.setAttribute("d", d);
					}
				}
			}
		}

		requestAnimationFrame(frame);
	}

	requestAnimationFrame(frame);
}
