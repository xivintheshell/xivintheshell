import {
	TANK_JOBS,
	RANGED_JOBS,
	MELEE_JOBS,
	CASTER_JOBS,
	HEALER_JOBS,
	LIMITED_JOBS,
	ALL_JOBS,
	JOBS,
} from "../Data/Jobs";
import { CooldownKey } from "../Data";
import {
	combineEffects,
	makeAbility,
	makeLimitBreak,
	makeResourceAbility,
	makeSpell,
} from "../Skills";
import { OverTimeBuff, EventTag, makeResource, CoolDown } from "../Resources";
import type { GameState } from "../GameState";
import { controller } from "../../Controller/Controller";
import { SHARED_LIMIT_BREAK_RESOURCES, LimitBreakResourceKey } from "../Data/Shared/LimitBreak";

//#region Helper functions

// Special case for RDM, because for some twelvesforsaken reason sprint/pot cancel dualcast
// And so do limit breaks! :(
const cancelDualcast = (state: GameState) => {
	if (state.job === "RDM" && state.tryConsumeResource("DUALCAST")) {
		controller.reportWarning({ kind: "custom", en: "dualcast dropped" });
	}
};

// NIN cannot use any other abilities while TCJ is active.
const notInTCJ = (state: Readonly<GameState>) =>
	state.job !== "NIN" || !state.hasResourceAvailable("TEN_CHI_JIN");

// Special case for NIN, where any action during a mudra causes a bunny.
const bunny = (state: GameState) => {
	if (state.job === "NIN" && state.hasResourceAvailable("MUDRA")) {
		state.gainStatus("BUNNY");
	}
};

// Hack for tincture/ether/ultra-pot shared cooldown (copied from the OC branch w/o sps/sks scaling).
// Our cd stack consumption code is kind of nasty, so this hack should be called onExecute
// for abilities that have a shared cd with varying duration.
const adjustCooldown = (state: GameState, baseCd: number, cdName: CooldownKey) => {
	state.cooldowns.set(new CoolDown(cdName, baseCd, 1, 1));
};

//#endregion

//#region Interrupts

makeAbility(TANK_JOBS, "INTERJECT", 18, "cd_HEAD_GRAZE", {
	applicationDelay: 0,
	cooldown: 30,
	assetPath: "Role/Interject.png",
	startsAuto: true,
});

makeAbility(RANGED_JOBS, "HEAD_GRAZE", 24, "cd_HEAD_GRAZE", {
	applicationDelay: 0,
	cooldown: 30,
	assetPath: "Role/Head Graze.png",
});

//#endregion

//#region Enemy-targeted mitigations

TANK_JOBS.forEach((job) => {
	makeResource(job, "REPRISAL", 1, { timeout: 15 });
});
makeResourceAbility(TANK_JOBS, "REPRISAL", 22, "cd_REPRISAL", {
	rscType: "REPRISAL",
	applicationDelay: 0.62,
	cooldown: 60,
	duration: (state) => (state.hasTraitUnlocked("ENHANCED_REPRISAL") && 15) || 10,
	assetPath: "Role/Reprisal.png",
	startsAuto: true,
});

MELEE_JOBS.forEach((job) => {
	makeResource(job, "FEINT", 1, { timeout: 15 });
});
makeResourceAbility(MELEE_JOBS, "FEINT", 22, "cd_FEINT", {
	rscType: "FEINT",
	applicationDelay: 0.537,
	cooldown: 90,
	duration: (state) => (state.hasTraitUnlocked("ENHANCED_FEINT") && 15) || 10,
	assetPath: "Role/Feint.png",
	validateAttempt: notInTCJ,
	onConfirm: bunny,
});

[...LIMITED_JOBS, ...CASTER_JOBS].forEach((job) => {
	makeResource(job, "ADDLE", 1, { timeout: 15 });
});
makeResourceAbility([...CASTER_JOBS, ...LIMITED_JOBS], "ADDLE", 8, "cd_ADDLE", {
	rscType: "ADDLE",
	applicationDelay: 0.621, // delayed
	cooldown: 90,
	duration: (state) => (state.hasTraitUnlocked("ENHANCED_ADDLE") && 15) || 10,
	assetPath: "Role/Addle.png",
});

//#endregion

//#region Self-targeted utility

TANK_JOBS.forEach((job) => {
	makeResource(job, "RAMPART", 1, { timeout: 20 });
});
makeResourceAbility(TANK_JOBS, "RAMPART", 8, "cd_RAMPART", {
	rscType: "RAMPART",
	applicationDelay: 0.62,
	cooldown: 90,
	assetPath: "Role/Rampart.png",
});

MELEE_JOBS.forEach((job) => {
	makeResource(job, "TRUE_NORTH", 1, { timeout: 10 });
});
makeResourceAbility(MELEE_JOBS, "TRUE_NORTH", 50, "cd_TRUE_NORTH", {
	rscType: "TRUE_NORTH",
	applicationDelay: 0,
	cooldown: 45,
	maxCharges: 2,
	assetPath: "Role/True North.png",
	validateAttempt: notInTCJ,
	onConfirm: bunny,
});

[...HEALER_JOBS, ...CASTER_JOBS, ...LIMITED_JOBS].forEach((job) => {
	makeResource(job, "SWIFTCAST", 1, { timeout: 10 });
});
makeResourceAbility(
	[...HEALER_JOBS, ...CASTER_JOBS, ...LIMITED_JOBS],
	"SWIFTCAST",
	18,
	"cd_SWIFTCAST",
	{
		rscType: "SWIFTCAST",
		applicationDelay: 0, // instant
		cooldown: 40, // set by trait in constructor
		assetPath: "Role/Swiftcast.png",
	},
);

[...HEALER_JOBS, ...CASTER_JOBS, ...LIMITED_JOBS].forEach((job) => {
	makeResource(job, "LUCID_DREAMING", 1, { timeout: 21 });
});
makeResourceAbility(
	[...HEALER_JOBS, ...CASTER_JOBS, ...LIMITED_JOBS],
	"LUCID_DREAMING",
	14,
	"cd_LUCID_DREAMING",
	{
		rscType: "LUCID_DREAMING",
		applicationDelay: 0.623, // delayed
		cooldown: 60,
		assetPath: "Role/Lucid Dreaming.png",
		onApplication: (state, node) => {
			const lucid = state.resources.get("LUCID_DREAMING") as OverTimeBuff;
			lucid.node = node;
			lucid.tickCount = 0;
			const nextLucidTickEvt = state.findNextQueuedEventByTag(EventTag.LucidTick);
			if (nextLucidTickEvt) {
				nextLucidTickEvt.addTag(EventTag.ManaGain);
			}
		},
	},
);

//#endregion

//#region Anti-knockback

[...TANK_JOBS, ...MELEE_JOBS, ...RANGED_JOBS].forEach((job) => {
	makeResource(job, "ARMS_LENGTH", 1, { timeout: 6.5 });
});
makeResourceAbility(
	[...TANK_JOBS, ...MELEE_JOBS, ...RANGED_JOBS],
	"ARMS_LENGTH",
	32,
	"cd_ARMS_LENGTH",
	{
		rscType: "ARMS_LENGTH",
		applicationDelay: 0.62,
		cooldown: 120,
		assetPath: "Role/Arms Length.png",
		validateAttempt: notInTCJ,
		onConfirm: bunny,
	},
);

[...HEALER_JOBS, ...CASTER_JOBS, ...LIMITED_JOBS].forEach((job) => {
	makeResource(job, "SURECAST", 1, { timeout: 6.5 });
});
makeResourceAbility(
	[...HEALER_JOBS, ...CASTER_JOBS, ...LIMITED_JOBS],
	"SURECAST",
	44,
	"cd_SURECAST",
	{
		rscType: "SURECAST",
		applicationDelay: 0, // surprisingly instant because arms length is not
		cooldown: 120,
		assetPath: "Role/Surecast.png",
	},
);

//#endregion

//#region Self-targeted healing

MELEE_JOBS.forEach((job) => {
	makeResource(job, "BLOODBATH", 1, { timeout: 20 });
});
makeResourceAbility(MELEE_JOBS, "BLOODBATH", 8, "cd_BLOODBATH", {
	rscType: "BLOODBATH",
	applicationDelay: 0.625,
	cooldown: 90,
	assetPath: "Role/Bloodbath.png",
	validateAttempt: notInTCJ,
	onConfirm: bunny,
});

makeAbility([...MELEE_JOBS, ...RANGED_JOBS], "SECOND_WIND", 12, "cd_SECOND_WIND", {
	healingPotency: 600,
	applicationDelay: 0.625,
	cooldown: 120,
	assetPath: "Role/Second Wind.png",
	validateAttempt: notInTCJ,
	onConfirm: bunny,
});

//#endregion

//#region Other-targeted utility

makeAbility(TANK_JOBS, "PROVOKE", 15, "cd_PROVOKE", {
	applicationDelay: 0.62,
	cooldown: 30,
	assetPath: "Role/Provoke.png",
	drawsAggro: true,
	startsAuto: true,
});

makeAbility(TANK_JOBS, "SHIRK", 48, "cd_SHIRK", {
	applicationDelay: 0,
	cooldown: 120,
	assetPath: "Role/Shirk.png",
});

makeAbility(TANK_JOBS, "LOW_BLOW", 25, "cd_LOW_BLOW", {
	applicationDelay: 0.62,
	cooldown: 25,
	assetPath: "Role/Low Blow.png",
	startsAuto: true,
});

makeSpell(HEALER_JOBS, "ESUNA", 10, {
	manaCost: 400,
	castTime: 0,
	applicationDelay: 1.14,
	assetPath: "Role/Esuna.png",
});

makeAbility(HEALER_JOBS, "RESCUE", 48, "cd_RESCUE", {
	applicationDelay: 0, // Who knows
	cooldown: 120,
	assetPath: "Role/Rescue.png",
});

makeAbility(MELEE_JOBS, "LEG_SWEEP", 10, "cd_LEG_SWEEP", {
	applicationDelay: 0.625,
	cooldown: 40,
	assetPath: "Role/Leg Sweep.png",
	validateAttempt: notInTCJ,
	onConfirm: bunny,
});

makeAbility(RANGED_JOBS, "LEG_GRAZE", 6, "cd_LEG_GRAZE", {
	applicationDelay: 0, // Who knows
	cooldown: 30,
	assetPath: "Role/Leg Graze.png",
});

makeAbility(RANGED_JOBS, "FOOT_GRAZE", 10, "cd_FOOT_GRAZE", {
	applicationDelay: 0, // Who knows
	cooldown: 30,
	assetPath: "Role/Foot Graze.png",
});

//#endregion

//#region All-jobs (Tincture and Sprint)

makeResourceAbility(ALL_JOBS, "TINCTURE", 1, "cd_TINCTURE", {
	rscType: "TINCTURE",
	applicationDelay: 0.64, // delayed // somewhere in the midrange of what's seen in logs
	cooldown: 270,
	assetPath: "General/Tincture.png",
	validateAttempt: notInTCJ,
	onExecute: (state) => adjustCooldown(state, 270, "cd_TINCTURE"),
	onConfirm: combineEffects(cancelDualcast, bunny),
});

makeAbility(
	ALL_JOBS.filter((job) => JOBS[job].usesMp),
	"SUPER_ETHER",
	1,
	"cd_TINCTURE",
	{
		applicationDelay: 0.64, // TODO verify
		assetPath: "General/Super-Ether.png",
		validateAttempt: notInTCJ,
		onExecute: (state) => adjustCooldown(state, 270, "cd_TINCTURE"),
		onConfirm: combineEffects(cancelDualcast, bunny, (state) =>
			state.resources.get("MANA").gain(1800),
		),
	},
);

makeAbility(ALL_JOBS, "ULTRA_POTION", 1, "cd_TINCTURE", {
	applicationDelay: 0.64, // TODO verify
	assetPath: "General/Ultra-Potion.png",
	validateAttempt: notInTCJ,
	onExecute: (state) => adjustCooldown(state, 67, "cd_TINCTURE"),
	onConfirm: combineEffects(cancelDualcast, bunny),
});

makeAbility(ALL_JOBS, "SPRINT", 1, "cd_SPRINT", {
	applicationDelay: 0.133, // delayed
	cooldown: 60,
	assetPath: "General/Sprint.png",
	validateAttempt: notInTCJ,
	onConfirm: combineEffects(cancelDualcast, bunny, (state) => {
		state.resources.get("SPRINT").gain(1);
		state.enqueueResourceDrop("SPRINT", state.isInCombat() ? 10 : 20);
	}),
});

// Fake auto-attack ability that is special-case hidden from the UI. Should never be constructable.
makeAbility(ALL_JOBS, "ATTACK", 1, "NEVER", {
	applicationDelay: 0.53,
});

//#endregion

//#region Limit Breaks

// Tank
TANK_JOBS.forEach((job) => {
	makeResource(job, "SHIELD_WALL", 1, { timeout: 10 });
	makeResource(job, "STRONGHOLD", 1, { timeout: 12 });
});

const consumeSharedLbBuffs = (state: GameState) =>
	Object.keys(SHARED_LIMIT_BREAK_RESOURCES).forEach((rscType) => {
		// Realistically this is only possible if you're fooling around in Explorer mode but still
		if (rscType !== "UNKNOWN") {
			state.tryConsumeResource(rscType as LimitBreakResourceKey);
		}
	});

makeLimitBreak(TANK_JOBS, "SHIELD_WALL", "cd_LIMIT_BREAK_1", {
	tier: "1",
	applicationDelay: 0.45,
	animationLock: 1.93,
	onApplication: (state) => {
		consumeSharedLbBuffs(state);
		state.gainStatus("SHIELD_WALL");
	},
});
makeLimitBreak(TANK_JOBS, "STRONGHOLD", "cd_LIMIT_BREAK_2", {
	tier: "2",
	applicationDelay: 0.89,
	animationLock: 3.86,
	onApplication: (state) => {
		consumeSharedLbBuffs(state);
		state.gainStatus("STRONGHOLD");
	},
});
TANK_JOBS.forEach((job) => {
	const action = JOBS[job].limitBreak ?? "UNKNOWN";
	const buff = JOBS[job].limitBreakBuff ?? "UNKNOWN";
	makeResource(job, buff, 1, { timeout: 8 });
	makeLimitBreak(job, action, "cd_LIMIT_BREAK_3", {
		tier: "3",
		applicationDelay: 1.34,
		animationLock: 3.86,
		onApplication: (state) => {
			consumeSharedLbBuffs(state);
			state.gainStatus(buff);
		},
	});
});

// Healer
makeLimitBreak(HEALER_JOBS, "HEALING_WIND", "cd_LIMIT_BREAK_1", {
	tier: "1",
	castTime: 2,
	healingPotency: 25,
	applicationDelay: 0.76,
	animationLock: 2.1,
});
makeLimitBreak(HEALER_JOBS, "BREATH_OF_THE_EARTH", "cd_LIMIT_BREAK_2", {
	tier: "2",
	castTime: 2,
	healingPotency: 50,
	applicationDelay: 0.8,
	animationLock: 5.13,
});
HEALER_JOBS.forEach((job) => {
	const action = JOBS[job].limitBreak ?? "UNKNOWN";
	makeLimitBreak(job, action, "cd_LIMIT_BREAK_3", {
		tier: "3",
		castTime: 2,
		healingPotency: 100,
		applicationDelay: 0.8,
		animationLock: 8.1,
	});
});

// DPS LB potency isn't directly related to normal job potency, but we do know their potencies relative to each other
// Potencies included here mainly to help visualize whether an LB's damage will take effect before an untargetable window/end of fight
// from: https://www.akhmorning.com/allagan-studies/limit-break/tables/#relative-damage

// Melee
makeLimitBreak(MELEE_JOBS, "BRAVER", "cd_LIMIT_BREAK_1", {
	tier: "1",
	castTime: 2,
	applicationDelay: 2.23,
	animationLock: 3.86,
	potency: 1000,
	validateAttempt: notInTCJ,
	onConfirm: bunny,
});
makeLimitBreak(MELEE_JOBS, "BLADEDANCE", "cd_LIMIT_BREAK_2", {
	tier: "2",
	castTime: 3,
	applicationDelay: 3.28,
	animationLock: 3.86,
	potency: 2200,
	validateAttempt: notInTCJ,
	onConfirm: bunny,
});
MELEE_JOBS.forEach((job) => {
	const action = JOBS[job].limitBreak ?? "UNKNOWN";
	makeLimitBreak(job, action, "cd_LIMIT_BREAK_3", {
		tier: "3",
		castTime: 4.5,
		applicationDelay: 2.26,
		animationLock: 3.7,
		potency: 3500,
		validateAttempt: notInTCJ,
		onConfirm: bunny,
	});
});

// Ranged
makeLimitBreak(RANGED_JOBS, "BIGSHOT", "cd_LIMIT_BREAK_1", {
	tier: "1",
	castTime: 2,
	applicationDelay: 2.23,
	animationLock: 3.1,
	potency: 540,
});
makeLimitBreak(RANGED_JOBS, "DESPERADO", "cd_LIMIT_BREAK_2", {
	tier: "2",
	castTime: 3,
	applicationDelay: 2.49,
	animationLock: 3.1,
	potency: 1170,
});
RANGED_JOBS.forEach((job) => {
	const action = JOBS[job].limitBreak ?? "UNKNOWN";
	makeLimitBreak(job, action, "cd_LIMIT_BREAK_3", {
		tier: "3",
		castTime: 4.5,
		applicationDelay: 3.16,
		animationLock: 3.7,
		potency: 1890,
	});
});

// Caster
makeLimitBreak(CASTER_JOBS, "SKYSHARD", "cd_LIMIT_BREAK_1", {
	tier: "1",
	castTime: 2,
	applicationDelay: 1.64,
	animationLock: 3.1,
	onConfirm: cancelDualcast,
	potency: 600,
});
makeLimitBreak(CASTER_JOBS, "STARSTORM", "cd_LIMIT_BREAK_2", {
	tier: "2",
	castTime: 3,
	applicationDelay: 3.75,
	animationLock: 5.1,
	onConfirm: cancelDualcast,
	potency: 1300,
});
CASTER_JOBS.forEach((job) => {
	const action = JOBS[job].limitBreak ?? "UNKNOWN";
	makeLimitBreak(job, action, "cd_LIMIT_BREAK_3", {
		tier: "3",
		castTime: 4.5,
		applicationDelay: 4.5,
		animationLock: 8.1,
		onConfirm: job === "RDM" ? cancelDualcast : undefined,
		potency: 2100,
	});
});

//#region
