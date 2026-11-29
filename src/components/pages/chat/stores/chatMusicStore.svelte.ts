import type {
	RoomMusicState,
	RotationAction,
	RotationOffer,
	RotationQueueItem,
} from "../chatTypes";
import { MusicClock } from "../musicClock";
import type { ChatMusicTrack } from "../musicTypes";
import type { AudioStatus, LocalAudioDiagnostic } from "../roomAudioPlayer";
import { formatClockSeconds } from "../services/format";
import type { MusicAudience } from "../services/wsClient";

export interface SingleLineLyricTiming {
	key: string;
	durationSec: number | null;
	elapsedSec: number;
	isPlaying: boolean;
}

export interface MobilePlaybackStatus {
	isListening: boolean;
	listenIntent?: boolean;
	audioStatus?: AudioStatus;
	isMuted: boolean;
	elapsedSec: number;
	durationSec: number;
	canDirectSkip: boolean;
	isSoloCoolingDown: boolean;
	soloCooldownRemainSec: number;
	hasVotedSkip: boolean;
	volume?: number;
	currentLyric?: string;
	currentLyricTiming?: SingleLineLyricTiming | null;
}

export interface MusicPanelHandle {
	toggleListenControl?: () => void;
	startListeningControl?: () => void;
	pauseListeningControl?: () => void;
	openPlayerTab?: () => void;
}

export interface PendingSongRequest {
	room: string;
	track?: ChatMusicTrack;
	anchor?: HTMLElement;
	randomPlaylistId?: string;
	fromOffer: boolean;
	finish: (ok: boolean) => void;
	setWaiting: (waiting: boolean) => void;
}

const VERSION_LABELS: [RegExp, string][] = [
	[/^(?:live\b|现场|現場|演唱会|演唱會)/iu, "现场版"],
	[/^(?:acoustic\b|不插电|不插電)/iu, "不插电版"],
	[/^(?:instrumental\b|karaoke\b|伴奏)/iu, "伴奏版"],
	[/^(?:re-?record(?:ed)?\b|重录|重錄)/iu, "重录版"],
	[/^(?:remaster(?:ed)?\b|重制|重製)/iu, "重制版"],
	[/^(?:cover\b|翻唱)/iu, "翻唱版"],
	[/^(?:remix\b|混音)/iu, "混音版"],
];

export function describeVersionDifference(
	original: RotationQueueItem,
	track: ChatMusicTrack,
	relation: RotationOffer["choices"][number]["relation"],
): string {
	if (relation === "same_artist_other") return "同歌手的另一首歌";
	const ending = track.title
		.normalize("NFKC")
		.match(
			/(?:\(([^()]+)\)|\[([^[\]]+)\]|【([^【】]+)】|\s[-–—]\s+([^\n]+))$/u,
		);
	const version = (
		ending?.[1] ??
		ending?.[2] ??
		ending?.[3] ??
		ending?.[4] ??
		""
	)
		.trim()
		.replace(/^(?:19|20)\d{2}\s+/u, "");
	const versionLabel = VERSION_LABELS.find(([pattern]) =>
		pattern.test(version),
	)?.[1];
	if (relation === "same_title") {
		return versionLabel ? `${versionLabel} · 歌手署名不同` : "歌手署名不同";
	}
	if (versionLabel) return versionLabel;
	if (original.album && track.album && original.album !== track.album) {
		return "收录专辑不同";
	}
	return "录音版本待确认";
}

export function describeVersionDuration(
	original: number | undefined,
	duration: number | undefined,
): string {
	if (!duration || duration <= 0 || !Number.isFinite(duration)) return "";
	const time = formatClockSeconds(duration);
	if (!original || original <= 0 || !Number.isFinite(original)) return time;
	const difference = Math.round(duration - original);
	if (!difference) return time;
	return `${time} · ${difference > 0 ? "长 " : "短 "}${Math.abs(difference)} 秒`;
}

export class ChatMusicStore {
	musicState: RoomMusicState | null = $state(null);
	musicAudience: MusicAudience = $state({ onlineCount: 0, listeningCount: 0 });
	localAudioDiagnostic: LocalAudioDiagnostic | null = $state.raw(null);
	clockOffsetMs: number = $state(0);
	hasClockSample = false;
	readonly musicClock: MusicClock = new MusicClock();

	chatAudio: HTMLAudioElement | null = $state(null);
	musicPanelRef: MusicPanelHandle | null = $state(null);
	pendingSongListen: { room: string; playUid: string } | null = $state(null);
	isListeningIntent: boolean = $state(false);
	memoryVolume: number = $state(0.8);
	playlistRefreshSeq: number = $state(0);
	isSkippingTrack: boolean = $state(false);
	pendingRandomRequestId: string | null = $state(null);

	mobilePlaybackStatus: MobilePlaybackStatus = $state({
		isListening: false,
		isMuted: true,
		elapsedSec: 0,
		durationSec: 0,
		canDirectSkip: false,
		isSoloCoolingDown: false,
		soloCooldownRemainSec: 0,
		hasVotedSkip: false,
		volume: 0.8,
		currentLyric: "",
	});

	// Rotation & version offer popover state
	rotationAction: RotationAction | null = $state(null);
	rotationOrigin: RotationQueueItem | null = $state(null);
	rotationOfferOpen: boolean = $state(false);
	songOfferOrigin: ChatMusicTrack | null = $state(null);
	fallbackSearch: { query: string; seq: number } | undefined =
		$state(undefined);
	versionAnchor: HTMLElement | undefined = $state.raw(undefined);
	versionPopover: HTMLElement | undefined = $state.raw(undefined);

	// Internal tracking maps / timers
	readonly songRequests: Map<string, PendingSongRequest> = new Map();
	pendingPlayQueuedUid: string | null = null;
	rotationRequestId = "";
	rotationOfferPlayUid = "";
	private skipPendingTimer: number | null = null;
	private rotationRequestTimer: number | undefined = undefined;
	private rotationOfferTimer: number | undefined = undefined;
	private fallbackSearchSeq = 0;

	constructor(initialVolume = 0.8) {
		this.memoryVolume = initialVolume;
		this.mobilePlaybackStatus.volume = initialVolume;
	}

	readonly serverNow: () => number = (): number => this.musicClock.now();

	patchMobilePlaybackStatus(status: MobilePlaybackStatus): void {
		const target = this.mobilePlaybackStatus;
		if (target.isListening !== status.isListening) {
			target.isListening = status.isListening;
		}
		if (target.listenIntent !== status.listenIntent) {
			target.listenIntent = status.listenIntent;
		}
		if (target.audioStatus !== status.audioStatus) {
			target.audioStatus = status.audioStatus;
		}
		if (target.isMuted !== status.isMuted) {
			target.isMuted = status.isMuted;
		}
		if (target.elapsedSec !== status.elapsedSec) {
			target.elapsedSec = status.elapsedSec;
		}
		if (target.durationSec !== status.durationSec) {
			target.durationSec = status.durationSec;
		}
		if (target.canDirectSkip !== status.canDirectSkip) {
			target.canDirectSkip = status.canDirectSkip;
		}
		if (target.isSoloCoolingDown !== status.isSoloCoolingDown) {
			target.isSoloCoolingDown = status.isSoloCoolingDown;
		}
		if (target.soloCooldownRemainSec !== status.soloCooldownRemainSec) {
			target.soloCooldownRemainSec = status.soloCooldownRemainSec;
		}
		if (target.hasVotedSkip !== status.hasVotedSkip) {
			target.hasVotedSkip = status.hasVotedSkip;
		}
		if (target.volume !== status.volume) {
			target.volume = status.volume;
		}
		if (target.currentLyric !== status.currentLyric) {
			target.currentLyric = status.currentLyric;
		}
		const prevTiming = target.currentLyricTiming;
		const nextTiming = status.currentLyricTiming;
		if (
			prevTiming?.key !== nextTiming?.key ||
			prevTiming?.durationSec !== nextTiming?.durationSec ||
			prevTiming?.elapsedSec !== nextTiming?.elapsedSec ||
			prevTiming?.isPlaying !== nextTiming?.isPlaying
		) {
			target.currentLyricTiming = nextTiming ?? null;
		}
	}

	bumpPlaylistRefresh(): void {
		this.playlistRefreshSeq += 1;
	}

	triggerFallbackSearch(query: string): void {
		this.fallbackSearch = { query, seq: ++this.fallbackSearchSeq };
	}

	clearPendingSongRequests(): void {
		for (const pending of this.songRequests.values()) {
			pending.finish(false);
		}
	}

	clearSkipPending(): void {
		this.isSkippingTrack = false;
		this.pendingPlayQueuedUid = null;
		if (this.skipPendingTimer !== null) {
			window.clearTimeout(this.skipPendingTimer);
			this.skipPendingTimer = null;
		}
	}

	startSkipPending(): void {
		this.isSkippingTrack = true;
		if (this.skipPendingTimer !== null) {
			window.clearTimeout(this.skipPendingTimer);
		}
		this.skipPendingTimer = window.setTimeout(() => {
			this.isSkippingTrack = false;
			this.pendingPlayQueuedUid = null;
			this.skipPendingTimer = null;
		}, 4500);
	}

	clearRotationRequest(): void {
		window.clearTimeout(this.rotationRequestTimer);
		this.rotationRequestTimer = undefined;
		this.rotationRequestId = "";
	}

	setRotationRequestTimer(fn: () => void, ms: number): void {
		window.clearTimeout(this.rotationRequestTimer);
		this.rotationRequestTimer = window.setTimeout(fn, ms);
	}

	setRotationOfferTimer(fn: () => void, ms: number): void {
		window.clearTimeout(this.rotationOfferTimer);
		this.rotationOfferTimer = window.setTimeout(fn, ms);
	}

	closeRotationOffer(): void {
		if (this.rotationAction?.pending) return;
		const anchor = this.versionAnchor;
		if (
			this.versionPopover?.contains(document.activeElement) &&
			anchor?.isConnected
		) {
			const button = anchor.matches("button")
				? anchor
				: anchor.querySelector<HTMLElement>("button:not([disabled])");
			button?.focus({ preventScroll: true });
		}
		this.clearRotationAction();
	}

	clearRotationAction(): void {
		this.clearRotationRequest();
		window.clearTimeout(this.rotationOfferTimer);
		this.rotationOfferTimer = undefined;
		this.rotationAction = null;
		this.rotationOrigin = null;
		this.songOfferOrigin = null;
		this.rotationOfferOpen = false;
		this.versionAnchor = undefined;
		this.rotationOfferPlayUid = "";
	}

	openRotationOffer(): void {
		if (!this.rotationAction?.offer || this.rotationAction.pending) return;
		this.rotationOfferOpen = true;
	}

	dispose(): void {
		this.clearPendingSongRequests();
		this.clearSkipPending();
		this.clearRotationAction();
	}
}
