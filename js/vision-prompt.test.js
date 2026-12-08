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

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  composeGeneratePrompt,
  decideShot,
  visionFingerprint,
  visionGeometryHappening,
  visionHowNarrative,
  visionPathwaysOf,
  visionPathwaysKey,
  visionPeopleMoodOf,
  techNames,
} from "./vision-prompt.mjs";

const placeBody = {
  place: "Portside Ward",
  year: 2026,
  challenge: {
    id: "portside-floods",
    title: "Portside floods",
    scene: "Low streets flood after storms; pump houses struggle.",
    problem: "Low streets flood after storms; pump houses struggle.",
  },
  stage: { id: "prototype" },
};

describe("vision pathways signature", () => {
  it("reads inventHow per island and ignores inventionName", () => {
    const body = {
      ...placeBody,
      inventionName: "Should Never Appear",
      inventionHow: "legacy leftover",
      pathways: [
        {
          techs: [{ id: "ai", name: "AI" }],
          howText: "Sensors radio the crest to the firehouse.",
        },
        {
          techs: [{ id: "iot", name: "IoT" }],
          inventHow: "Street boards drop before the tide peaks.",
        },
      ],
    };
    const paths = visionPathwaysOf(body);
    assert.equal(paths.length, 2);
    assert.match(visionHowNarrative(body), /Sensors radio/);
    assert.match(visionHowNarrative(body), /Street boards/);
    assert.ok(!/Should Never Appear/.test(visionHowNarrative(body)));
    assert.ok(!/legacy leftover/.test(visionHowNarrative(body)));
    assert.deepEqual(techNames(body).sort(), ["AI", "IoT"]);

    const world = {
      place: body.place,
      title: body.challenge.title,
      scene: body.challenge.scene,
      visualSetting: body.challenge.scene,
    };
    const shot = decideShot(body, { dataUrl: "data:image/jpeg;base64,xx" }, world);
    assert.match(shot.happening, /Sensors radio/);
    assert.match(shot.happening, /Street boards/);
    assert.ok(!/Should Never Appear/.test(shot.happening));
  });

  it("keeps a plain tile's how-text and name in the shot", () => {
    const body = {
      ...placeBody,
      pathways: [
        {
          techs: [{ id: "inv-farm", name: "Community farm" }],
          howText:
            "Neighbors plant and share a food garden on the school lot this season.",
          status: "idea",
        },
      ],
    };
    const world = {
      place: body.place,
      title: body.challenge.title,
      scene: body.challenge.scene,
      visualSetting: body.challenge.scene,
    };
    const shot = decideShot(body, null, world);
    assert.match(shot.happening, /food garden/);
    const prompt = composeGeneratePrompt(world, shot, "present");
    assert.match(prompt, /food garden/);
    assert.match(prompt, /Community farm/);
  });

  it("fingerprint changes when one island inventHow changes, not when a name is set", () => {
    const a = {
      ...placeBody,
      inventionName: "Alpha",
      pathways: [
        { techs: [{ id: "ai", name: "AI" }], howText: "Mesh alerts crews." },
      ],
    };
    const named = { ...a, inventionName: "Beta" };
    assert.equal(visionFingerprint(a), visionFingerprint(named));
    const b = {
      ...a,
      pathways: [
        { techs: [{ id: "ai", name: "AI" }], howText: "Mesh pages the quay." },
      ],
    };
    assert.notEqual(visionFingerprint(a), visionFingerprint(b));
    assert.notEqual(visionPathwaysKey(a), visionPathwaysKey(b));
  });

  it("idea pathways are thinking, not installed; applied pathways are in use", () => {
    const body = {
      ...placeBody,
      pathways: [
        {
          techs: [{ id: "ai", name: "AI" }],
          howText: "A mesh of cheap water sensors that pages the quay.",
          status: "idea",
          touching: [],
        },
      ],
      givens: [
        {
          id: "crisis-local",
          kind: "crisis",
          role: "local",
          name: "Floods",
          applied: false,
        },
      ],
    };
    const geo = visionGeometryHappening(body, body.place);
    assert.match(geo, /thinking|considering/i);
    assert.match(geo, /not yet installed/i);
    assert.match(geo, /water sensors/);
    assert.match(geo, /Floods/);
    assert.ok(!/in use/i.test(geo));
    const world = {
      place: body.place,
      title: body.challenge.title,
      scene: body.challenge.scene,
      visualSetting: body.challenge.scene,
    };
    const shot = decideShot(body, { dataUrl: "data:image/jpeg;base64,xx" }, world);
    assert.equal(shot.reason, "Board geometry frames the shot");
    assert.match(shot.happening, /thinking|considering/i);

    const applied = {
      ...body,
      pathways: [
        {
          techs: [{ id: "ai", name: "AI" }],
          howText: "A mesh of cheap water sensors that pages the quay.",
          status: "applied",
          touching: [
            { id: "crisis-local", kind: "crisis", role: "local", name: "Floods" },
          ],
        },
      ],
      givens: [
        {
          id: "crisis-local",
          kind: "crisis",
          role: "local",
          name: "Floods",
          applied: true,
        },
      ],
    };
    const used = visionGeometryHappening(applied, applied.place);
    assert.match(used, /in use/i);
    assert.match(used, /Floods/);
    assert.ok(!/not yet installed/i.test(used));
    assert.notEqual(visionFingerprint(body), visionFingerprint(applied));
    assert.notEqual(visionPathwaysKey(body), visionPathwaysKey(applied));
  });

  it("peopleMood follows local crisis lamp; missing local is ordinary faces", () => {
    const world = {
      place: placeBody.place,
      title: placeBody.challenge.title,
      scene: placeBody.challenge.scene,
      visualSetting: placeBody.challenge.scene,
    };
    const none = { ...placeBody, pathways: [], givens: [] };
    assert.equal(visionPeopleMoodOf(none), "neutral");
    const sad = {
      ...placeBody,
      peopleMood: "sad",
      pathways: [
        {
          techs: [{ id: "ai", name: "AI" }],
          howText: "Sensors radio the crest.",
          status: "applied",
          touching: [
            { id: "crisis-local", kind: "crisis", role: "local", name: "Floods" },
          ],
        },
      ],
      givens: [
        {
          id: "crisis-local",
          kind: "crisis",
          role: "local",
          name: "Floods",
          lamp: "red",
          applied: true,
        },
      ],
    };
    assert.equal(visionPeopleMoodOf(sad), "sad");
    const shot = decideShot(sad, { dataUrl: "data:image/jpeg;base64,xx" }, world);
    assert.equal(shot.peopleMood, "sad");
    assert.match(shot.happening, /worn and sad/i);
    const prompt = composeGeneratePrompt(world, shot, "prototype");
    assert.match(prompt, /worn and sad/i);
    assert.ok(!/serious hope/i.test(prompt));

    const glad = {
      ...sad,
      peopleMood: "happy",
      givens: [{ ...sad.givens[0], lamp: "green" }],
    };
    assert.equal(visionPeopleMoodOf(glad), "happy");
    assert.notEqual(visionFingerprint(sad), visionFingerprint(glad));
    const happyShot = decideShot(glad, { dataUrl: "data:image/jpeg;base64,xx" }, world);
    assert.match(happyShot.happening, /relieved and glad/i);
  });

  it("legacy inventionHow still works when pathways is omitted", () => {
    const body = {
      ...placeBody,
      techs: [{ id: "drones", name: "Drones" }],
      inventionHow:
        "Neighbors share a mesh of cheap water sensors that trigger street-level diversion boards before the tide peaks.",
    };
    assert.match(visionHowNarrative(body), /water sensors/);
    const world = {
      place: body.place,
      title: body.challenge.title,
      scene: body.challenge.scene,
      visualSetting: body.challenge.scene,
    };
    const shot = decideShot(body, { dataUrl: "data:image/jpeg;base64,xx" }, world);
    assert.equal(shot.reason, "Learner story frames the shot");
  });

  it("paints a final climax instead of a leftover challenge beat", () => {
    const challengeBeat = {
      angle: "ethicist",
      label: "Ethicist",
      phase: "posed",
      question: "Who pays for this?",
      speech: "This plan ignores the poorest streets.",
    };
    const body = {
      ...placeBody,
      outcomeKind: "win",
      pathways: [
        {
          techs: [{ id: "solar", name: "Solar Power" }],
          howText: "Panels on clinic roofs keep the lights on.",
        },
      ],
      challengeBeat,
    };
    const world = {
      place: body.place,
      title: body.challenge.title,
      scene: body.challenge.scene,
      visualSetting: body.challenge.scene,
    };
    const prior = { dataUrl: "data:image/jpeg;base64,xx" };
    const shot = decideShot(body, prior, world);
    assert.equal(shot.continuity, "climax");
    assert.equal(shot.reason, "Final win climax");
    assert.match(shot.happening, /crisis in Portside Ward has eased/i);
    assert.doesNotMatch(shot.happening, /public challenge|Ethicist/i);

    const challengeOnly = decideShot({ ...body, outcomeKind: null }, prior, world);
    assert.match(challengeOnly.reason, /Challenge posed/i);
    assert.match(challengeOnly.happening, /public challenge/i);
  });

  it("distinguishes superheroMode, heroDomains, and outcomeKind in fingerprints without altering standard runs", () => {
    const std = {
      ...placeBody,
      pathways: [{ techs: [{ id: "solar", name: "Solar Power" }], howText: "Panels on clinic roofs." }],
    };
    const shBase = { ...std, superheroMode: true, heroDomains: [] };
    const shPower = { ...std, superheroMode: true, heroDomains: ["power"] };
    const shTeam = { ...std, superheroMode: true, heroDomains: ["power", "portal"] };
    const shWin = { ...shTeam, outcomeKind: "win" };
    const shCollapse = { ...shTeam, outcomeKind: "collapse" };

    assert.notEqual(visionFingerprint(std), visionFingerprint(shBase));
    assert.notEqual(visionFingerprint(shBase), visionFingerprint(shPower));
    assert.notEqual(visionFingerprint(shPower), visionFingerprint(shTeam));
    assert.notEqual(visionFingerprint(shTeam), visionFingerprint(shWin));
    assert.notEqual(visionFingerprint(shWin), visionFingerprint(shCollapse));
  });
});
