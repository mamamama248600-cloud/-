import { useRef, useState } from 'react';
import { ArrowLeft, Check, Eye, Lock } from 'lucide-react';
import {
  CALIPER_OPTIONS,
  CARS,
  CarCustomization,
  CarUpgrades,
  DEFAULT_CUSTOMIZATION,
  getEffectiveCarStats,
  LiveryStyle,
  PAINT_OPTIONS,
  PlayerProgress,
  RIM_OPTIONS,
  TimeOfDay,
  UnderglowOption,
  UPGRADE_COSTS,
  UpgradeKey,
  WeatherType,
  WingOption,
} from '../game/types';

interface GaragePanelProps {
  progress: PlayerProgress;
  onBack: () => void;
  onSelectCar: (carId: string) => void;
  onBuyCar: (carId: string) => void;
  onSetPaint: (carId: string, hex: string) => void;
  onSetRim: (carId: string, hex: string) => void;
  onSetCustomization: (carId: string, patch: Partial<CarCustomization>) => void;
  onUpgrade: (carId: string, key: UpgradeKey) => void;
  onPreviewChange: (weather: WeatherType | null, tod: TimeOfDay | null, interior: boolean) => void;
  onOrbitDrag: (deltaX: number) => void;
  onPlayNow: () => void;
}

const UPGRADE_META: Array<{ key: UpgradeKey; label: string }> = [
  { key: 'engine', label: 'Engine Block' },
  { key: 'turbo', label: 'Twin Turbo' },
  { key: 'handling', label: 'Tires & Brakes' },
  { key: 'nitro', label: 'Nitro System' },
];

const LIVERY_ITEMS: Array<{ id: LiveryStyle; label: string }> = [
  { id: 'none', label: 'Clean' },
  { id: 'centerStripe', label: 'Center' },
  { id: 'twinStripe', label: 'Twin' },
  { id: 'sideAccent', label: 'Side' },
];

const WING_ITEMS: Array<{ id: WingOption; label: string }> = [
  { id: 'stock', label: 'Stock' },
  { id: 'lip', label: 'Lip' },
  { id: 'gt', label: 'GT' },
  { id: 'swan', label: 'Swan' },
];

const UNDERGLOW_ITEMS: Array<{ id: UnderglowOption; label: string; hex: string }> = [
  { id: 'none', label: 'Off', hex: '#1e293b' },
  { id: 'amber', label: 'Amber', hex: '#f59e0b' },
  { id: 'cyan', label: 'Cyan', hex: '#38bdf8' },
  { id: 'red', label: 'Red', hex: '#ef4444' },
  { id: 'white', label: 'White', hex: '#e2e8f0' },
];

export function GaragePanel({
  progress,
  onBack,
  onSelectCar,
  onBuyCar,
  onSetPaint,
  onSetRim,
  onSetCustomization,
  onUpgrade,
  onPreviewChange,
  onOrbitDrag,
  onPlayNow,
}: GaragePanelProps) {
  const dragXRef = useRef<number | null>(null);
  const [tab, setTab] = useState<'style' | 'tune'>('style');
  const [previewWeather, setPreviewWeather] = useState<WeatherType>(progress.settings.weather);
  const [previewTod, setPreviewTod] = useState<TimeOfDay>(
    progress.settings.timeOfDay === 'dynamic' ? 'sunset' : progress.settings.timeOfDay
  );
  const [interiorView, setInteriorView] = useState(false);

  const selectedCar = CARS.find((c) => c.id === progress.selectedCarId) ?? CARS[0];
  const unlocked = progress.unlockedCarIds.includes(selectedCar.id);
  const upgrades: CarUpgrades = progress.carUpgrades[selectedCar.id] ?? {
    engine: 1,
    turbo: 1,
    handling: 1,
    nitro: 1,
  };
  const custom: CarCustomization =
    progress.carCustomizations[selectedCar.id] ?? DEFAULT_CUSTOMIZATION;
  const stats = getEffectiveCarStats(selectedCar, upgrades);
  const paintHex = progress.carPaints[selectedCar.id] ?? selectedCar.defaultPaint;
  const rimHex = progress.carRims[selectedCar.id] ?? selectedCar.defaultRim;
  const displayTopSpeed =
    progress.settings.speedUnit === 'mph'
      ? `${Math.round(stats.topSpeedKmh * 0.621371)} mph`
      : `${stats.topSpeedKmh} km/h`;

  const applyPreview = (w: WeatherType, t: TimeOfDay, intr: boolean) => {
    setPreviewWeather(w);
    setPreviewTod(t);
    setInteriorView(intr);
    onPreviewChange(w, t, intr);
  };

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between safe-area-hud pointer-events-none"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button, input')) return;
        dragXRef.current = e.clientX;
      }}
      onPointerMove={(e) => {
        if (dragXRef.current === null) return;
        const dx = e.clientX - dragXRef.current;
        dragXRef.current = e.clientX;
        onOrbitDrag(dx);
      }}
      onPointerUp={() => {
        dragXRef.current = null;
      }}
      onPointerCancel={() => {
        dragXRef.current = null;
      }}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4 pointer-events-auto">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-10 px-3 flex items-center gap-1.5 bg-[#0a0f18]/88 hover:bg-[#172133] border border-white/15 text-sm font-medium text-slate-100 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div>
            <div className="text-xs text-slate-400">
              {selectedCar.brand} · {selectedCar.classLabel}
            </div>
            <h2 className="font-display font-bold text-2xl sm:text-3xl leading-none text-slate-50">
              {selectedCar.name}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Quick camera toggle (interior cockpit vs exterior orbit) */}
          <button
            type="button"
            onClick={() => applyPreview(previewWeather, previewTod, !interiorView)}
            className={`h-10 px-3 flex items-center gap-1.5 border text-xs font-semibold whitespace-nowrap transition-colors ${
              interiorView
                ? 'bg-amber-500 text-[#090c12] border-amber-400'
                : 'bg-[#0a0f18]/88 hover:bg-[#172133] border-white/15 text-slate-200'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            {interiorView ? 'Exterior' : 'Cockpit'}
          </button>

          <div className="bg-[#0a0f18]/88 border border-white/12 px-3 py-1.5 text-right">
            <div className="text-[11px] text-slate-400 leading-none">Credits</div>
            <div className="font-mono font-bold text-base text-amber-400 tabular-nums">
              {progress.credits.toLocaleString()} CR
            </div>
          </div>
          {unlocked && (
            <button
              type="button"
              onClick={onPlayNow}
              className="h-10 px-5 bg-amber-500 hover:bg-amber-400 text-[#090c12] font-display font-bold tracking-wide text-sm whitespace-nowrap"
            >
              Drive Car
            </button>
          )}
        </div>
      </div>

      {/* Middle: Live preview switchers on left + Compact Specs/Custom/Upgrades on right */}
      <div className="flex items-end justify-between flex-1 py-2 overflow-hidden gap-3">
        <div className="hidden md:flex flex-col gap-1.5 pointer-events-auto self-end mb-1">
          <div className="bg-[#0a0f18]/82 border border-white/12 p-1.5 flex items-center gap-1">
            {(['sunrise', 'midday', 'sunset', 'night'] as TimeOfDay[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => applyPreview(previewWeather, t, interiorView)}
                className={`px-2 py-1 text-[11px] font-medium capitalize whitespace-nowrap ${
                  previewTod === t ? 'bg-amber-500 text-[#090c12] font-semibold' : 'text-slate-300 hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="bg-[#0a0f18]/82 border border-white/12 p-1.5 flex items-center gap-1">
            {(['clear', 'rain', 'storm', 'fog'] as WeatherType[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => applyPreview(w, previewTod, interiorView)}
                className={`px-2 py-1 text-[11px] font-medium capitalize whitespace-nowrap ${
                  previewWeather === w ? 'bg-sky-400 text-[#090c12] font-semibold' : 'text-slate-300 hover:text-white'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        </div>

        <div className="pointer-events-auto w-full max-w-[336px] max-h-full overflow-y-auto pv-scroll bg-[#0a0f18]/88 border border-white/12 p-3.5 flex flex-col gap-3 ml-auto">
          {/* Performance Bars */}
          <div className="flex flex-col gap-1.5 pb-2.5 border-b border-white/10">
            <StatBar label="Top Speed" value={stats.topSpeedKmh} max={410} display={displayTopSpeed} />
            <StatBar label="Acceleration" value={stats.acceleration} max={100} display={`${stats.acceleration}`} />
            <StatBar label="Handling" value={stats.handling} max={100} display={`${stats.handling}`} />
            <StatBar label="Nitro Power" value={stats.nitroPower} max={100} display={`${stats.nitroPower}`} />
          </div>

          {/* Unlock button if unowned */}
          {!unlocked ? (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-slate-400 leading-snug">{selectedCar.description}</p>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-300">Unlock Vehicle</span>
                <span className="font-mono font-bold text-amber-400 tabular-nums">
                  {selectedCar.price.toLocaleString()} CR
                </span>
              </div>
              <button
                type="button"
                disabled={progress.credits < selectedCar.price}
                onClick={() => onBuyCar(selectedCar.id)}
                className="h-10 w-full bg-amber-500 hover:bg-amber-400 disabled:bg-white/10 disabled:text-slate-500 text-[#090c12] font-display font-bold text-sm transition-colors"
              >
                {progress.credits >= selectedCar.price
                  ? `Purchase · ${selectedCar.price.toLocaleString()} CR`
                  : `Need ${(selectedCar.price - progress.credits).toLocaleString()} More CR`}
              </button>
            </div>
          ) : (
            <>
              {/* Style vs Performance tabs */}
              <div className="grid grid-cols-2 gap-1 bg-[#121926] p-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => setTab('style')}
                  className={`h-8 text-xs font-display font-bold tracking-wide ${
                    tab === 'style' ? 'bg-amber-500 text-[#090c12]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Visuals
                </button>
                <button
                  type="button"
                  onClick={() => setTab('tune')}
                  className={`h-8 text-xs font-display font-bold tracking-wide ${
                    tab === 'tune' ? 'bg-amber-500 text-[#090c12]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Performance
                </button>
              </div>

              {tab === 'style' ? (
                <div className="flex flex-col gap-2.5">
                  {/* Paint Swatches */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300 font-medium">Paint Finish</span>
                      <span className="text-slate-400">
                        {PAINT_OPTIONS.find((p) => p.hex === paintHex)?.name ?? 'Custom'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {PAINT_OPTIONS.map((p) => {
                        const active = p.hex.toLowerCase() === paintHex.toLowerCase();
                        return (
                          <button
                            key={p.id}
                            type="button"
                            aria-label={`Paint ${p.name}`}
                            onClick={() => onSetPaint(selectedCar.id, p.hex)}
                            className={`w-6 h-6 border transition-transform ${
                              active ? 'border-amber-400 scale-110' : 'border-white/25 hover:border-white/60'
                            }`}
                            style={{ backgroundColor: p.hex }}
                          />
                        );
                      })}
                    </div>
                  </div>

                  {/* Rim & Caliper Swatches */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                      <span className="text-xs text-slate-300 font-medium">Rims</span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {RIM_OPTIONS.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            aria-label={`Rim ${r.name}`}
                            onClick={() => onSetRim(selectedCar.id, r.hex)}
                            className={`w-5 h-5 border ${
                              r.hex.toLowerCase() === rimHex.toLowerCase()
                                ? 'border-amber-400 scale-110'
                                : 'border-white/25'
                            }`}
                            style={{ backgroundColor: r.hex }}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-xs text-slate-300 font-medium">Calipers</span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {CALIPER_OPTIONS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            aria-label={`Caliper ${c.name}`}
                            onClick={() =>
                              onSetCustomization(selectedCar.id, { caliperColor: c.hex })
                            }
                            className={`w-5 h-5 border ${
                              c.hex.toLowerCase() === custom.caliperColor.toLowerCase()
                                ? 'border-amber-400 scale-110'
                                : 'border-white/25'
                            }`}
                            style={{ backgroundColor: c.hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Livery */}
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300 font-medium">Livery Stripes</span>
                    <div className="grid grid-cols-4 gap-1">
                      {LIVERY_ITEMS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onSetCustomization(selectedCar.id, { livery: item.id })}
                          className={`h-7 text-[11px] font-semibold border whitespace-nowrap ${
                            custom.livery === item.id
                              ? 'bg-amber-500 text-[#090c12] border-amber-400'
                              : 'bg-[#121a28] text-slate-200 border-white/14'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Rear Wing */}
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300 font-medium">Rear Aero Wing</span>
                    <div className="grid grid-cols-4 gap-1">
                      {WING_ITEMS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onSetCustomization(selectedCar.id, { wing: item.id })}
                          className={`h-7 text-[11px] font-semibold border whitespace-nowrap ${
                            custom.wing === item.id
                              ? 'bg-amber-500 text-[#090c12] border-amber-400'
                              : 'bg-[#121a28] text-slate-200 border-white/14'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Underglow */}
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300 font-medium">Underglow</span>
                    <div className="grid grid-cols-5 gap-1">
                      {UNDERGLOW_ITEMS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() =>
                            onSetCustomization(selectedCar.id, { underglow: item.id })
                          }
                          className={`h-7 text-[10px] font-semibold border flex items-center justify-center gap-1 ${
                            custom.underglow === item.id
                              ? 'border-amber-400 bg-[#1c283d] text-white'
                              : 'border-white/14 bg-[#121a28] text-slate-300'
                          }`}
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: item.hex }}
                          />
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Ride Stance */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300 font-medium">Suspension Stance</span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {custom.stanceMm > 0 ? `+${custom.stanceMm}` : custom.stanceMm} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-20}
                      max={10}
                      step={2}
                      value={custom.stanceMm}
                      onChange={(e) =>
                        onSetCustomization(selectedCar.id, {
                          stanceMm: parseInt(e.target.value, 10),
                        })
                      }
                      className="pv-range w-full"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {UPGRADE_META.map((u) => {
                    const lvl = upgrades[u.key];
                    const isMax = lvl >= 5;
                    const cost = isMax ? 0 : UPGRADE_COSTS[lvl];
                    const canAfford = !isMax && progress.credits >= cost;
                    return (
                      <div key={u.key} className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-100 leading-tight">
                            {u.label}
                          </div>
                          <div className="flex items-center gap-1 mt-1">
                            {[1, 2, 3, 4, 5].map((step) => (
                              <div
                                key={step}
                                className={`h-1.5 w-4 ${
                                  step <= lvl ? 'bg-amber-400' : 'bg-white/15'
                                }`}
                              />
                            ))}
                            <span className="text-[10px] text-slate-400 ml-1 tabular-nums">
                              Lv {lvl}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => onUpgrade(selectedCar.id, u.key)}
                          className={`h-8 px-2.5 text-xs font-mono font-semibold whitespace-nowrap border transition-colors ${
                            isMax
                              ? 'border-emerald-500/40 text-emerald-400 bg-emerald-950/30 cursor-default'
                              : canAfford
                              ? 'border-amber-400 text-amber-300 hover:bg-amber-500 hover:text-[#090c12]'
                              : 'border-white/10 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {isMax ? 'MAX' : `${cost.toLocaleString()} CR`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Bottom Vehicle Selector Strip */}
      <div className="flex items-end justify-between gap-3 pointer-events-auto">
        <div className="flex items-center gap-2 overflow-x-auto pv-scroll pb-0.5 max-w-full">
          {CARS.map((car) => {
            const isSelected = car.id === selectedCar.id;
            const isOwned = progress.unlockedCarIds.includes(car.id);
            return (
              <button
                key={car.id}
                type="button"
                onClick={() => onSelectCar(car.id)}
                className={`shrink-0 px-3.5 py-2 border text-left transition-colors min-w-[138px] ${
                  isSelected
                    ? 'bg-amber-500/18 border-amber-400 text-slate-50'
                    : 'bg-[#0a0f18]/86 border-white/14 text-slate-300 hover:border-white/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>{car.classLabel}</span>
                  {isOwned ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Lock className="w-3 h-3 text-slate-500" />
                  )}
                </div>
                <div className="font-display font-bold text-sm leading-tight mt-0.5 whitespace-nowrap">
                  {car.name}
                </div>
                {!isOwned && (
                  <div className="font-mono text-[11px] text-amber-400 tabular-nums mt-0.5">
                    {car.price.toLocaleString()} CR
                  </div>
                )}
              </button>
            );
          })}
        </div>
        <div className="hidden lg:block text-xs text-slate-300/80 bg-[#0a0f18]/72 border border-white/10 px-2.5 py-1.5 whitespace-nowrap">
          Drag screen to rotate car
        </div>
      </div>
    </div>
  );
}

function StatBar({
  label,
  value,
  max,
  display,
}: {
  label: string;
  value: number;
  max: number;
  display: string;
}) {
  const pct = Math.max(8, Math.min(100, Math.round((value / max) * 100)));
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-300">{label}</span>
        <span className="font-mono font-semibold text-slate-100 tabular-nums">{display}</span>
      </div>
      <div className="h-1.5 bg-white/12">
        <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
