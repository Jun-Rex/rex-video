/*
 * Derived from Oil UI / oil-motion-effect, Copyright (c) 2026 oil-oil.
 * SPDX-License-Identifier: MIT. Full notice: LICENSE.oil-ui.
 * https://github.com/oil-oil/oil-ui/blob/5c8578209764900df93fba6762cd74ba88e23cab/skills/oil-motion-effect/scripts/spring.mjs
 * Rex Video: sample the analytical position in seconds, without the CLI,
 * CSS quantization or forced final sample. Added a delayed start and alias.
 */
function spring(t, preset = 'snappy') {
  if (!Number.isFinite(t)) throw new TypeError('spring time must be a finite number of seconds');
  let response, bounce;
  switch (preset) {
    case 'snap':
    case 'snappy': response = 0.28; bounce = 0.12; break;
    case 'glide': response = 0.42; bounce = 0; break;
    case 'flow': response = 0.50; bounce = 0; break;
    case 'pop': response = 0.32; bounce = 0.32; break;
    default:
      if (!preset || typeof preset !== 'object' || Array.isArray(preset)) {
        throw new TypeError('spring preset must be snap, snappy, glide, flow, pop or {response, bounce}');
      }
      ({response, bounce = 0} = preset);
  }
  if (!Number.isFinite(response) || response <= 0 || !Number.isFinite(bounce) || bounce < 0 || bounce >= 1) {
    throw new RangeError('spring requires response > 0 and 0 <= bounce < 1');
  }
  if (t <= 0) return 0;
  const phase = (2 * Math.PI * t) / response;
  const damping = 1 - bounce;
  const decay = Math.exp(-damping * phase);
  if (decay === 0) return 1;
  if (damping === 1) return 1 - decay * (1 + phase);
  const freq = Math.sqrt(1 - damping * damping);
  return 1 - decay * (Math.cos(phase * freq) + damping / freq * Math.sin(phase * freq));
}
