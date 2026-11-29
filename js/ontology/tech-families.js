/*
Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon

This file is part of Future Forge.

Future Forge is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

Future Forge is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with Future Forge. If not, see <https://www.gnu.org/licenses/>.
*/

/**
 * Shared 11-family emerging-technology hierarchy covering all 29 TECHS.
 * Used uniformly by the full-screen "+ Add Tech" catalog and the Workbench
 * "Pair Techs (Convergence)" helper.
 */

export const EMTECH_FAMILIES = Object.freeze([
  {
    id: "ai",
    label: "AI",
    icon: "🧠",
    world: "bits",
    primaryTechId: "ai",
    subtitle: "Models, vision, speech & reasoning",
    techIds: ["ai"],
  },
  {
    id: "robots",
    label: "Robots",
    icon: "🤖",
    world: "atoms",
    primaryTechId: "robots",
    subtitle: "Autonomous physical labor & tooling",
    techIds: ["robots"],
  },
  {
    id: "computing",
    label: "Compute",
    icon: "01",
    world: "bits",
    primaryTechId: "computing",
    subtitle: "Classical edge servers & quantum processors",
    techIds: ["computing", "quantum"],
  },
  {
    id: "energy",
    label: "Power / Energy",
    icon: "⚡",
    world: "atoms",
    primaryTechId: "energy",
    subtitle: "Solar, wind, storage, geothermal, nuclear & ocean",
    techIds: ["energy", "solar", "wind", "battery", "geothermal", "nuclear", "tidal", "wave"],
  },
  {
    id: "crypto",
    label: "Crypto",
    icon: "🪙",
    world: "split",
    primaryTechId: "crypto",
    subtitle: "Tamper-evident ledgers & programmable escrow",
    techIds: ["crypto"],
  },
  {
    id: "iot",
    label: "IoT",
    icon: "📡",
    world: "split",
    primaryTechId: "iot",
    subtitle: "Connected field sensors & actuators",
    techIds: ["iot"],
  },
  {
    id: "print3d",
    label: "3D Printing & Matter",
    icon: "🖨️",
    world: "split",
    primaryTechId: "print3d",
    subtitle: "Additive fabrication, engineered materials & nano",
    techIds: ["print3d", "materials", "nano"],
  },
  {
    id: "vr",
    label: "AR/VR",
    icon: "🥽",
    world: "split",
    primaryTechId: "vr",
    subtitle: "Spatial overlays, training & remote guidance",
    techIds: ["vr"],
  },
  {
    id: "transportation",
    label: "Transportation",
    icon: "🚚",
    world: "atoms",
    primaryTechId: "transportation",
    subtitle: "Transit, drones, self-driving & space",
    techIds: ["transportation", "self-driving", "drones", "space"],
  },
  {
    id: "networks",
    label: "Networks",
    icon: "🌐",
    world: "bits",
    primaryTechId: "networks",
    subtitle: "Satellite mesh, fiber & quantum links",
    techIds: ["networks", "quantum-internet"],
  },
  {
    id: "lifeforce",
    label: "Lifeforce",
    icon: "🦠",
    world: "split",
    primaryTechId: "synbio",
    subtitle: "Synbio, sequencing, gene editing, alt-protein & BCI",
    techIds: ["synbio", "gene-sequencing", "genetic-engineering", "alt-proteins", "bci"],
  },
]);

const FAMILY_BY_TECH_ID = new Map();
for (const fam of EMTECH_FAMILIES) {
  for (const tid of fam.techIds) {
    FAMILY_BY_TECH_ID.set(tid, fam);
  }
}

/**
 * Return the top-level family object for any catalog techId.
 * @param {string|null|undefined} techId
 */
export function familyForTechId(techId) {
  return FAMILY_BY_TECH_ID.get(String(techId || "")) || null;
}

/**
 * Group normalized catalog items (from view.catalog) into the 11 top-level families.
 * Preserves recommended, onBoard, costLabel, and why flags at both family and member level.
 *
 * @param {object[]} catalogTechs
 */
export function buildFamilyCatalog(catalogTechs = []) {
  const byId = new Map(
    (Array.isArray(catalogTechs) ? catalogTechs : [])
      .filter((t) => t && t.id)
      .map((t) => [t.id, t])
  );

  return EMTECH_FAMILIES.map((fam) => {
    const members = fam.techIds.map((id) => byId.get(id)).filter(Boolean);
    const primary = byId.get(fam.primaryTechId) || members[0] || null;
    const recommendedMember = members.find((m) => m.recommended) || null;
    return {
      id: fam.id,
      label: fam.label,
      icon: fam.icon || primary?.icon || "",
      world: fam.world || primary?.world || "bits",
      subtitle: fam.subtitle,
      primaryTechId: fam.primaryTechId,
      isMulti: fam.techIds.length > 1,
      recommended: Boolean(recommendedMember),
      onBoard: members.some((m) => m.onBoard),
      costLabel: members.length === 1 ? primary?.costLabel || "" : "",
      why: recommendedMember?.why || primary?.why || fam.subtitle,
      members,
    };
  }).filter((fam) => fam.members.length > 0 || byId.size === 0);
}
