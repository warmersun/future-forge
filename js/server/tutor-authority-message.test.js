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
import { TUTOR_SIGN_IN_MESSAGE, tutorAuthorityMessage } from "./tutor-authority-message.mjs";

describe("tutorAuthorityMessage", () => {
  it("uses the sign-in sentence only for sign_in_required", () => {
    assert.equal(tutorAuthorityMessage("sign_in_required"), TUTOR_SIGN_IN_MESSAGE);
    for (const error of [
      "content_required",
      "subscription_required",
      "package_authority_unavailable",
      "package_reference_forbidden",
      "quests_unavailable",
      "something_else",
    ]) {
      assert.equal(tutorAuthorityMessage(error).includes("Sign in"), false, error);
    }
  });
});
