import type { MapId, RaidMapId, SimEvent, WorldSnapshot } from '@goose-extract/core';
import { GooseAudioEngine } from '@goose-extract/audio';
import { GooseRenderer } from '@goose-extract/render';
import {
  COPY_BUTTONS,
  createRollingOpIdGenerator,
  GooseSessionController,
} from '@goose-extract/session';
import { InputController, queryInputElements } from './input/input-controller.ts';
import { createWebAudioPlatform, createWebRenderHost, createWebStorageAdapter } from './platform/web-host.ts';
import { HudView, queryHudElements } from './ui/hud-view.ts';
import { MinimapView, queryMinimapElements } from './ui/minimap-view.ts';
import { OverlayView, queryOverlayElements } from './ui/overlay-view.ts';

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;

function parseInitialSeed(): number | undefined {
  const raw = new URLSearchParams(window.location.search).get('seed');
  if (raw === null) return undefined;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed >>> 0 : undefined;
}

class GooseH5App {
  private readonly session: GooseSessionController;
  private readonly renderer: GooseRenderer;
  private readonly audio: GooseAudioEngine;
  private readonly hudView: HudView;
  private readonly minimapView: MinimapView;
  private readonly overlayView: OverlayView;
  private readonly input: InputController;
  private readonly opIdGen = createRollingOpIdGenerator(
    `h5_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  );
  private audioUnlocked = false;
  private bagOnlyOpen = false;
  private disposed = false;
  private lastMapId: MapId;
  private lastSeed: number;
  private lastBgmMode: 'hideout' | 'raid' | null | undefined = undefined;
  private settlementInputsCleared = false;
  private rafId = 0;
  private lastTimeMs = 0;
  private accumulator = 0;

  constructor() {
    const canvasHost = document.getElementById('canvas-host');
    if (!canvasHost) throw new Error('Missing #canvas-host');

    this.session = new GooseSessionController({
      storage: createWebStorageAdapter(),
      initialSeed: parseInitialSeed(),
      initialScreen: 'hideout',
    });
    const world = this.session.getWorld();
    const initSnap = world.getSnapshot();
    this.lastMapId = world.map.id;
    this.lastSeed = initSnap.seed;

    this.renderer = new GooseRenderer(createWebRenderHost(canvasHost), world.map);
    this.audio = new GooseAudioEngine(createWebAudioPlatform());
    const initialMuted = this.session.getProfile().muted;
    this.audio.setMuted(initialMuted);
    this.audio.setMediaUrls({
      hideoutBgm: './assets/bgm-hideout.mp3',
      raidBgm: './assets/bgm-raid.mp3',
      extractSfx: './assets/sfx-extract.mp3',
    });

    const togglePause = () => this.setPaused(!this.session.getHudViewModel().paused, true);
    const goHideout = () => this.runUiAction(() => this.session.enterHideout(), true);
    const deployMap = (mapId?: RaidMapId) =>
      this.runUiAction(() => this.session.deployRaid(undefined, mapId), true);
    const quickHeal = (id?: 'bandage' | 'medkit' | 'biscuit') =>
      this.runUiAction(() => this.session.useQuickHeal(id));
    const throwGrenade = () => this.runUiAction(() => this.session.throwGrenade());

    this.minimapView = new MinimapView(queryMinimapElements(), {
      onClose: () => this.setMinimapOpen(false, true),
    });

    this.hudView = new HudView(queryHudElements(), {
      worldToScreen: (wx, wy, wz) => this.renderer.worldToScreen(wx, wy, wz),
      onDismissTitleCover: () => this.runUiAction(() => this.session.dismissTitleCover()),
      onToggleMinimap: () => this.toggleMinimap(),
      onToggleMute: () => this.toggleMute(),
      onTogglePause: togglePause,
      onWeaponSlotClick: () => {
        this.unlockAudio();
        this.input?.requestReload();
        this.audio.playUiTick();
      },
      onHealSlotClick: () => quickHeal(),
      onGrenadeSlotClick: () => throwGrenade(),
      onBagSlotClick: () => this.toggleBag(),
      onInteractClick: () => this.triggerInteract(),
      onOpenHideoutStation: (k) => this.runUiAction(() => this.session.openHideoutStation(k), true),
    });
    this.hudView.setMuted(initialMuted);

    this.overlayView = new OverlayView(queryOverlayElements(), {
      getCashTargetPoint: () => this.hudView.getCashTargetPoint(),
      onCloseLoot: () => this.closeAllOverlays(),
      onTakeLootSlot: (uid) => this.runUiAction(() => this.session.takeLootSlot(uid)),
      onTakeAllLoot: () =>
        this.runUiAction(() => {
          const taken = this.session.takeAllRevealedLoot();
          if (taken.length === 0) {
            this.audio.playUiTick();
          }
          return taken;
        }),
      onTakeLootSlotToSafebox: (uid) =>
        this.runUiAction(() => {
          const ok = this.session.takeLootSlotToSafebox(uid);
          if (!ok) this.audio.playUiTick();
          return ok;
        }),
      onMoveBagToSafebox: (uid) =>
        this.runUiAction(() => this.session.moveBagToSafebox(uid), true),
      onMoveSafeboxToBag: (uid) =>
        this.runUiAction(() => this.session.moveSafeboxToBag(uid), true),
      onCloseHideout: () => this.closeAllOverlays(),
      onSellStashItem: (uid) => {
        if (
          !this.runUiAction(() =>
            this.session.sellStashItem(uid, this.nextOpId(`sell_stash:${uid}`)),
          )
        ) {
          this.audio.playUiTick();
        }
      },
      onClearJunkStash: () => {
        const sold = this.runUiAction(() =>
          this.session.clearJunkStash(this.nextOpId('clear_junk:all')),
        );
        if (sold === 0) this.audio.playUiTick();
      },
      onBuyMerchantOffer: (offerId) =>
        this.runUiAction(
          () => this.session.buyMerchantOffer(offerId, this.nextOpId(`merchant:${offerId}`)),
          true,
        ),
      onBuyBagUpgrade: (cash) =>
        this.runUiAction(() =>
          this.session.buyBagUpgrade(cash, this.nextOpId(`upgrade_bag:${cash ? 'cash' : 'mat'}`)),
        ),
      onBuyShotgunUpgrade: (cash) =>
        this.runUiAction(() =>
          this.session.buyShotgunUpgrade(
            cash,
            this.nextOpId(`upgrade_shotgun:${cash ? 'cash' : 'mat'}`),
          ),
        ),
      onBuySafeboxUpgrade: (cash) =>
        this.runUiAction(() =>
          this.session.buySafeboxUpgrade(
            cash,
            this.nextOpId(`upgrade_safebox:${cash ? 'cash' : 'mat'}`),
          ),
        ),
      onBuyStashUpgrade: (cash) =>
        this.runUiAction(() =>
          this.session.buyStashUpgrade(
            cash,
            this.nextOpId(`upgrade_stash:${cash ? 'cash' : 'mat'}`),
          ),
        ),
      onEquipWeapon: (weaponId) => this.runUiAction(() => this.session.equipWeapon(weaponId), true),
      onToggleWeaponMod: (modId) =>
        this.runUiAction(() => this.session.toggleWeaponMod(modId), true),
      onClaimGoal: (goalId) =>
        this.runUiAction(() => this.session.claimGoal(goalId, this.nextOpId(`claim_goal:${goalId}`))),
      onSetCosmetic: (patch) => this.runUiAction(() => this.session.setCosmetic(patch), true),
      onDeployMap: (mapId) => deployMap(mapId),
      onResumePause: () => this.setPaused(false, true),
      onReturnHideout: goHideout,
      onRestartRaid: () => deployMap(),
    });

    // Side-effect free construction: call input.init() strictly AFTER `this.input` is assigned.
    this.input = new InputController(queryInputElements(), {
      screenToWorld: (cx, cy) => this.renderer.screenToWorld(cx, cy),
      getSnapshot: () => this.session.getWorld().getSnapshot(),
      getScreen: () => this.session.getScreen(),
      isTitleCoverVisible: () => this.session.getHudViewModel().titleCoverVisible,
      isPaused: () => this.session.getHudViewModel().paused,
      isOverlayOpen: () => this.isOverlayOpen(),
      onFirstUserGesture: () => this.unlockAudio(),
      onTogglePause: togglePause,
      onToggleBag: () => this.toggleBag(),
      onToggleMinimap: () => this.toggleMinimap(),
      onCloseOverlay: () => this.closeAllOverlays(),
      onInteract: () => this.triggerInteract(),
      onQuickHeal: () => quickHeal(),
      onThrowGrenade: () => throwGrenade(),
      onSettlementConfirm: goHideout,
      onTouchModeChange: () => {
        if (this.input) this.syncUi(0);
      },
      onPointerChange: (x, y) => this.hudView?.setPointerPosition(x, y),
    });

    this.input.init();
    this.input.resetAimFromPlayer(initSnap.player.x, initSnap.player.z);
    window.addEventListener('resize', this.handleResize);
    this.handleResize();
    this.syncUi(0);
    this.lastTimeMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private nextOpId(actionKey: string): string {
    return this.opIdGen.next(actionKey, performance.now());
  }

  private unlockAudio(): void {
    if (this.audioUnlocked) return;
    this.audioUnlocked = true;
    this.audio.unlock();
    this.lastBgmMode = undefined;
    this.syncBgmMode(this.session.getHudViewModel());
  }

  private syncBgmMode(
    hudVm: ReturnType<GooseSessionController['getHudViewModel']>,
  ): void {
    const mode: 'hideout' | 'raid' | null = hudVm.paused
      ? null
      : hudVm.screen === 'raid'
        ? 'raid'
        : hudVm.screen === 'hideout'
          ? 'hideout'
          : null;
    if (mode === this.lastBgmMode) return;
    this.lastBgmMode = mode;
    this.audio.setBgmMode(mode);
  }

  private runUiAction<T>(fn: () => T, playTick = false): T {
    this.unlockAudio();
    if (playTick) this.audio.playUiTick();
    const res = fn();
    this.flushImmediateEvents();
    return res;
  }

  private isOverlayOpen(): boolean {
    return (
      this.bagOnlyOpen ||
      this.minimapView.isOpen() ||
      this.session.getHudViewModel().openContainerId !== null ||
      this.session.getHideoutOverlayViewModel() !== null
    );
  }

  private closeAllOverlays(): void {
    this.bagOnlyOpen = false;
    this.minimapView.setOpen(false);
    this.hudView.setMinimapOpen(false);
    this.session.closeContainer();
    this.session.closeHideoutOverlay();
    this.syncUi(0);
  }

  private toggleMute(): void {
    this.unlockAudio();
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.session.setMuted(next);
    this.hudView.setMuted(next);
    if (!next) this.audio.playUiTick();
  }

  private setPaused(paused: boolean, playTick = false): void {
    this.unlockAudio();
    if (playTick) this.audio.playUiTick();
    if (paused) {
      this.minimapView.setOpen(false);
      this.hudView.setMinimapOpen(false);
    }
    this.session.setPaused(paused);
    if (paused) this.input?.clearHeldInputs();
    this.syncUi(0);
  }

  private setMinimapOpen(open: boolean, playTick = false): void {
    this.unlockAudio();
    if (open) {
      if (this.session.getScreen() !== 'raid' || this.session.getHudViewModel().paused) return;
      this.bagOnlyOpen = false;
      this.session.closeContainer();
      this.input?.clearHeldInputs();
    }
    this.minimapView.setOpen(open);
    this.hudView.setMinimapOpen(open);
    if (playTick) this.audio.playUiTick();
    this.syncUi(0);
  }

  private toggleMinimap(): void {
    if (this.session.getScreen() !== 'raid' || this.session.getHudViewModel().paused) return;
    this.setMinimapOpen(!this.minimapView.isOpen(), true);
  }

  private toggleBag(): void {
    this.unlockAudio();
    if (this.session.getScreen() !== 'raid' || this.session.getHudViewModel().paused) return;
    if (this.minimapView.isOpen()) {
      this.minimapView.setOpen(false);
      this.hudView.setMinimapOpen(false);
      this.session.closeContainer();
      this.bagOnlyOpen = true;
      this.input?.clearHeldInputs();
      this.syncUi(0);
    } else if (this.isOverlayOpen()) {
      this.closeAllOverlays();
    } else {
      this.bagOnlyOpen = true;
      this.input?.clearHeldInputs();
      this.syncUi(0);
    }
    this.audio.playUiTick();
  }

  private triggerInteract(): void {
    if (this.runUiAction(() => this.session.interactNearest()) && this.isOverlayOpen()) {
      this.input?.clearHeldInputs();
    }
  }

  private checkMapRebuild(): void {
    const world = this.session.getWorld();
    const snap = world.getSnapshot();
    if (world.map.id === this.lastMapId && snap.seed === this.lastSeed) return;
    this.lastMapId = world.map.id;
    this.lastSeed = snap.seed;
    this.bagOnlyOpen = false;
    this.minimapView.setOpen(false);
    this.minimapView.invalidateCache();
    this.hudView.setMinimapOpen(false);
    this.settlementInputsCleared = false;
    this.input?.clearHeldInputs();
    this.input?.resetAimFromPlayer(snap.player.x, snap.player.z);
    if (world.map.id !== 'hideout_yard') {
      this.input?.resetPointerInside();
    }
    this.hudView.resetTransient();
    this.overlayView.resetCache();
    this.renderer.rebuildMap(world.map);
  }

  private triggerTouchHaptic(events: readonly SimEvent[]): void {
    if (!this.input?.isTouchMode()) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    let durationMs = 0;
    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i]!;
      if (ev.type === 'barrel_exploded' || ev.type === 'grenade_exploded') {
        if (26 > durationMs) durationMs = 26;
      } else if (ev.type === 'hit_player') {
        if (22 > durationMs) durationMs = 22;
      } else if (ev.type === 'hit_enemy' && ev.isPlayer && ev.crit) {
        if (18 > durationMs) durationMs = 18;
      } else if (
        (ev.type === 'loot_revealed' || ev.type === 'loot_taken') &&
        ev.rarity === 'gold'
      ) {
        if (15 > durationMs) durationMs = 15;
      } else if (ev.type === 'shot_fired' && ev.isPlayer) {
        if (8 > durationMs) durationMs = 8;
      }
    }
    if (durationMs > 0) {
      try {
        navigator.vibrate(durationMs);
      } catch {
        // Silently skip on iOS Safari or restricted webviews.
      }
    }
  }

  private dispatchEvents(events: readonly SimEvent[], snap: WorldSnapshot, dt: number): void {
    if (events.length > 0) {
      for (let i = 0; i < events.length; i += 1) {
        const ev = events[i]!;
        if (ev.type === 'hit_enemy' && ev.isPlayer) {
          const dmgVal = Math.max(1, Math.round(ev.damage));
          this.hudView.spawnDamageFloat(
            ev.x,
            1.35,
            ev.z,
            ev.crit ? `${dmgVal}!` : String(dmgVal),
            ev.crit ? 'crit' : 'normal',
          );
          if (ev.crit) {
            this.hudView.triggerCritMarker(ev.x, 0.9, ev.z);
          }
        } else if (ev.type === 'barrel_exploded' || ev.type === 'grenade_exploded') {
          this.hudView.spawnDamageFloat(ev.x, 1.35, ev.z, COPY_BUTTONS.boom, 'blast');
        } else if (ev.type === 'hit_player') {
          this.hudView.triggerHitArc(ev.fromX ?? snap.player.x, ev.fromZ ?? snap.player.z);
        }
      }
      this.triggerTouchHaptic(events);
      this.audio.handleEvents(events, snap.player.x, snap.player.z);
    }

    const guide = this.input?.getTouchAimGuide() ?? null;
    const hudVm = this.session.getHudViewModel();
    if (guide !== null && guide.active) {
      this.renderer.setAimGuide(true, {
        firing: guide.firing,
        dirX: guide.dirX,
        dirZ: guide.dirZ,
        lockedEnemyId: guide.lockedEnemyId,
        cancelled: guide.cancelled,
        weaponId: hudVm.weaponId,
        spreadDeg: snap.player.spreadDeg,
      });
    } else {
      this.renderer.setAimGuide(false);
    }

    this.renderer.sync(snap, events, dt);
  }

  private flushImmediateEvents(): void {
    this.checkMapRebuild();
    const events = this.session.drainEvents();
    if (events.length > 0) this.dispatchEvents(events, this.session.getWorld().getSnapshot(), 0);
    this.syncUi(0);
  }

  private syncUi(dt: number): void {
    if (!this.input || !this.hudView || !this.overlayView || !this.minimapView) return;
    const hudVm = this.session.getHudViewModel();
    this.syncBgmMode(hudVm);
    if (hudVm.screen !== 'raid') {
      this.bagOnlyOpen = false;
      if (this.minimapView.isOpen()) {
        this.minimapView.setOpen(false);
        this.hudView.setMinimapOpen(false);
      }
    }
    if (hudVm.screen === 'settlement' && !this.settlementInputsCleared) {
      this.settlementInputsCleared = true;
      this.input.clearHeldInputs();
    }
    const snap = this.session.getWorld().getSnapshot();
    const lootVm = this.session.getLootOverlayViewModel(this.bagOnlyOpen);
    const hideoutVm = this.session.getHideoutOverlayViewModel();

    this.hudView.sync(
      hudVm,
      {
        playerX: snap.player.x,
        playerZ: snap.player.z,
        playerAlive: snap.player.alive,
        spreadDeg: snap.player.spreadDeg,
        touchMode: this.input.isTouchMode(),
        overlayOpen: lootVm !== null || hideoutVm !== null || this.minimapView.isOpen(),
        pointerInside: this.input.isPointerInside(),
        activeHideoutOverlay: hideoutVm?.kind ?? null,
        ammo: snap.player.ammo,
        maxAmmo: snap.player.maxAmmo,
        reloading: snap.player.reloading,
        hasLootOrCash:
          snap.player.bag.length > 0 ||
          snap.player.safebox.length > 0 ||
          snap.player.cash > 0,
        extractTargetX: hudVm.nearestExtraction?.worldX ?? null,
        extractTargetZ: hudVm.nearestExtraction?.worldZ ?? null,
        inExtractZone: snap.player.extractZoneId !== null,
      },
      dt,
    );
    this.minimapView.sync(
      this.minimapView.isOpen() ? this.session.getMinimapViewModel() : null,
      dt,
    );
    this.overlayView.syncPause(hudVm.paused, hudVm.screen, hudVm.pauseLootWarning);
    this.overlayView.syncLoot(lootVm);
    this.overlayView.syncHideout(hideoutVm);
    this.overlayView.syncSettlement(this.session.getSettlementViewModel());
    this.input.syncTouchLayout();
  }

  private readonly handleResize = (): void => {
    this.renderer.resize(
      window.innerWidth,
      window.innerHeight,
      Math.min(window.devicePixelRatio || 1, 2),
    );
  };

  private readonly loop = (nowMs: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const frameDt = Math.min(Math.max(0, (nowMs - this.lastTimeMs) / 1000), MAX_FRAME_DT);
    this.lastTimeMs = nowMs;

    const frameEvents: SimEvent[] = [];
    const hudBefore = this.session.getHudViewModel();
    if (!hudBefore.paused && hudBefore.screen !== 'settlement') {
      this.accumulator += frameDt;
      let consumed = false;
      while (this.accumulator >= FIXED_DT) {
        frameEvents.push(...this.session.step(FIXED_DT, this.input.buildInput(!consumed)));
        consumed = true;
        this.accumulator -= FIXED_DT;
      }
    } else {
      this.accumulator = 0;
      frameEvents.push(...this.session.drainEvents());
    }

    this.checkMapRebuild();
    const snap = this.session.getWorld().getSnapshot();
    this.dispatchEvents(frameEvents, snap, this.session.getHudViewModel().paused ? 0 : frameDt);
    this.renderer.render();
    this.syncUi(frameDt);
  };

  public handlePageHide(persisted: boolean): void {
    if (persisted) {
      this.minimapView.setOpen(false);
      this.hudView.setMinimapOpen(false);
      this.input?.clearHeldInputs();
      if (this.session.getScreen() !== 'settlement') {
        this.session.setPaused(true);
      }
      this.syncUi(0);
      return;
    }
    this.dispose();
  }

  public handlePageShow(persisted: boolean): void {
    if (!persisted || this.disposed) return;
    this.lastTimeMs = performance.now();
    this.accumulator = 0;
    this.handleResize();
    this.syncUi(0);
    if (this.rafId === 0) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    window.removeEventListener('resize', this.handleResize);
    this.overlayView.resetCache();
    this.input?.dispose();
    this.renderer.dispose();
    this.audio.dispose();
  }
}

const app = new GooseH5App();
window.addEventListener('pagehide', (e: PageTransitionEvent) => {
  app.handlePageHide(e.persisted);
});
window.addEventListener('pageshow', (e: PageTransitionEvent) => {
  app.handlePageShow(e.persisted);
});
