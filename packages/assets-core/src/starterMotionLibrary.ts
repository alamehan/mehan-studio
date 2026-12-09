import {
  extractMechanismRoleSuffix,
  type FoundryRigContract,
  type MotionClipSpec,
  type MotionLibraryV1,
  MotionLibraryV1Schema,
} from "@mehan-studio/schema";

const RAW_STARTER_MOTION_LIBRARY = {
  kind: "mehan.motion-library/v1",
  id: "mehan-starter-motion-library",
  titleEn: "Mehan Starter Motion Library",
  titleId: "Pustaka Gerak Awal Mehan",
  clips: [
    {
      id: "drop-bounce-in",
      titleEn: "Drop & Bounce In",
      titleId: "Jatuh & Memantul Masuk",
      scope: "universal",
      requires: {},
      intent: "entrance",
      tags: ["entrance", "drop", "bounce", "masuk", "jatuh"],
      durationSec: 0.8,
      loop: false,
      entrance: true,
      tracks: [
        {
          target: "root",
          channel: "translate",
          unit: "h",
          keys: [
            [0, [0, 0.35, 0], "easeIn"],
            [0.36, [0, 0, 0], "easeOut"],
            [0.5, [0, 0.06, 0], "easeIn"],
            [0.62, [0, 0, 0], "easeOut"],
            [0.7, [0, 0.015, 0], "easeIn"],
            [0.78, [0, 0, 0], "linear"],
            [0.8, [0, 0, 0], "linear"],
          ],
        },
        {
          target: "root",
          channel: "scale",
          keys: [
            [0, [0.001, 0.001, 0.001], "easeOut"],
            [0.12, [0.92, 1.08, 0.92], "linear"],
            [0.34, [0.92, 1.08, 0.92], "easeOut"],
            [0.38, [1.1, 0.86, 1.1], "easeOut"],
            [0.52, [1, 1, 1], "easeInOut"],
            [0.8, [1, 1, 1], "linear"],
          ],
        },
      ],
    },
    {
      id: "pop-in",
      titleEn: "Elastic Pop In",
      titleId: "Muncul Elastis",
      scope: "universal",
      requires: {},
      intent: "entrance",
      tags: ["entrance", "pop", "appear", "muncul"],
      durationSec: 0.6,
      loop: false,
      entrance: true,
      tracks: [
        {
          target: "root",
          channel: "scale",
          keys: [
            [0, [0.001, 0.001, 0.001], "easeOutBack"],
            [0.45, [1, 1, 1], "linear"],
            [0.6, [1, 1, 1], "linear"],
          ],
        },
        {
          target: "root",
          channel: "translate",
          unit: "h",
          keys: [
            [0, [0, 0, 0], "easeOut"],
            [0.2, [0, 0.06, 0], "easeInOut"],
            [0.45, [0, 0, 0], "linear"],
            [0.6, [0, 0, 0], "linear"],
          ],
        },
      ],
    },
    {
      id: "slide-in-from-left",
      titleEn: "Slide In From Screen Left",
      titleId: "Meluncur Masuk dari Kiri Layar",
      scope: "universal",
      requires: {},
      intent: "entrance",
      tags: ["entrance", "slide", "vehicle", "meluncur"],
      durationSec: 0.8,
      loop: false,
      entrance: true,
      tracks: [
        {
          target: "root",
          channel: "translate",
          unit: "h",
          keys: [
            [0, [-1.2, 0, 0], "easeOut"],
            [0.7, [0, 0, 0], "linear"],
            [0.8, [0, 0, 0], "linear"],
          ],
        },
        {
          target: "root",
          channel: "rotateDeg",
          keys: [
            [0, [0, 0, 0], "easeOut"],
            [0.35, [0, 0, -6], "easeInOut"],
            [0.7, [0, 0, 0], "linear"],
            [0.8, [0, 0, 0], "linear"],
          ],
        },
        {
          target: "root",
          channel: "scale",
          keys: [
            [0, [0.001, 0.001, 0.001], "step"],
            [0.02, [1, 1, 1], "linear"],
            [0.8, [1, 1, 1], "linear"],
          ],
        },
      ],
    },
    {
      id: "hop-attention",
      titleEn: "Double Attention Hop",
      titleId: "Loncat Kecil Perhatian",
      scope: "universal",
      requires: {},
      intent: "reaction",
      tags: ["hop", "attention", "excited", "loncat"],
      durationSec: 0.7,
      loop: false,
      tracks: [
        {
          target: "root",
          channel: "translate",
          unit: "h",
          keys: [
            [0, [0, 0, 0], "linear"],
            [0.08, [0, 0, 0], "easeOut"],
            [0.22, [0, 0.14, 0], "easeIn"],
            [0.36, [0, 0, 0], "easeOut"],
            [0.5, [0, 0.05, 0], "easeIn"],
            [0.62, [0, 0, 0], "linear"],
            [0.7, [0, 0, 0], "linear"],
          ],
        },
        {
          target: "root",
          channel: "scale",
          keys: [
            [0, [1, 1, 1], "easeOut"],
            [0.08, [1.06, 0.9, 1.06], "easeOut"],
            [0.2, [0.96, 1.06, 0.96], "easeInOut"],
            [0.36, [1.06, 0.92, 1.06], "easeOut"],
            [0.48, [1, 1, 1], "linear"],
            [0.7, [1, 1, 1], "linear"],
          ],
        },
      ],
    },
    {
      id: "wobble-alert",
      titleEn: "Attention Wobble",
      titleId: "Goyang Peringatan",
      scope: "universal",
      requires: {},
      intent: "reaction",
      tags: ["wobble", "alert", "surprise", "goyang"],
      durationSec: 0.9,
      loop: false,
      tracks: [
        {
          target: "root",
          channel: "rotateDeg",
          keys: [
            [0, [0, 0, 0], "easeOut"],
            [0.12, [0, 0, 8], "easeInOut"],
            [0.3, [0, 0, -6], "easeInOut"],
            [0.48, [0, 0, 4], "easeInOut"],
            [0.66, [0, 0, -2], "easeInOut"],
            [0.9, [0, 0, 0], "linear"],
          ],
        },
      ],
    },
    {
      id: "shake-impact",
      titleEn: "Impact Shake",
      titleId: "Guncangan Benturan",
      scope: "universal",
      requires: {},
      intent: "reaction",
      tags: ["shake", "impact", "hit", "guncang"],
      durationSec: 0.6,
      loop: false,
      tracks: [
        {
          target: "root",
          channel: "translate",
          unit: "h",
          keys: [
            [0, [0, 0, 0], "linear"],
            [0.06, [0.03, 0, 0], "linear"],
            [0.12, [-0.03, 0, 0], "linear"],
            [0.18, [0.022, 0, 0], "linear"],
            [0.24, [-0.016, 0, 0], "linear"],
            [0.32, [0.008, 0, 0], "linear"],
            [0.42, [0, 0, 0], "linear"],
            [0.6, [0, 0, 0], "linear"],
          ],
        },
      ],
    },
    {
      id: "tilt-reveal",
      titleEn: "Hero Tilt Reveal",
      titleId: "Miring Pamer Objek",
      scope: "universal",
      requires: {},
      intent: "action",
      tags: ["reveal", "tilt", "present", "pamer"],
      durationSec: 1.2,
      loop: false,
      tracks: [
        {
          target: "root",
          channel: "rotateDeg",
          keys: [
            [0, [0, 0, 0], "easeInOut"],
            [0.45, [10, 18, 0], "easeInOut"],
            [0.8, [10, 18, 0], "easeInOut"],
            [1.2, [0, 0, 0], "linear"],
          ],
        },
        {
          target: "root",
          channel: "translate",
          unit: "h",
          keys: [
            [0, [0, 0, 0], "easeInOut"],
            [0.45, [0, 0.08, 0], "easeInOut"],
            [0.8, [0, 0.08, 0], "easeInOut"],
            [1.2, [0, 0, 0], "linear"],
          ],
        },
      ],
    },
    {
      id: "spin-showcase",
      titleEn: "360 Showcase Spin",
      titleId: "Putar Pamer 360",
      scope: "universal",
      requires: {},
      intent: "action",
      tags: ["spin", "showcase", "turntable", "putar"],
      durationSec: 1.6,
      loop: false,
      tracks: [
        {
          target: "root",
          channel: "rotateDeg",
          keys: [
            [0, [0, 0, 0], "easeInOut"],
            [1.6, [0, 360, 0], "linear"],
          ],
        },
        {
          target: "root",
          channel: "translate",
          unit: "h",
          keys: [
            [0, [0, 0, 0], "easeInOut"],
            [0.8, [0, 0.05, 0], "easeInOut"],
            [1.6, [0, 0, 0], "linear"],
          ],
        },
      ],
    },
    {
      id: "shrink-out",
      titleEn: "Shrink Out",
      titleId: "Mengecil Hilang",
      scope: "universal",
      requires: {},
      intent: "exit",
      tags: ["exit", "disappear", "shrink", "hilang"],
      durationSec: 0.45,
      loop: false,
      tracks: [
        {
          target: "root",
          channel: "scale",
          keys: [
            [0, [1, 1, 1], "easeOut"],
            [0.12, [1.06, 1.06, 1.06], "easeIn"],
            [0.45, [0.001, 0.001, 0.001], "linear"],
          ],
        },
      ],
    },
    {
      id: "float-bob-loop",
      titleEn: "Float Hover Loop",
      titleId: "Melayang Lembut",
      scope: "universal",
      requires: {},
      intent: "idle_loop",
      tags: ["idle", "float", "hover", "melayang"],
      durationSec: 3,
      loop: true,
      tracks: [
        {
          target: "root",
          channel: "translate",
          unit: "h",
          keys: [
            [0, [0, 0, 0], "easeInOut"],
            [1.5, [0, 0.04, 0], "easeInOut"],
            [3, [0, 0, 0], "linear"],
          ],
        },
        {
          target: "root",
          channel: "rotateDeg",
          keys: [
            [0, [0, 0, 0], "easeInOut"],
            [0.75, [1.5, 0, 1.5], "easeInOut"],
            [2.25, [-1.5, 0, -1.5], "easeInOut"],
            [3, [0, 0, 0], "linear"],
          ],
        },
      ],
    },
    {
      id: "gentle-bob-loop",
      titleEn: "Water Bob Loop",
      titleId: "Mengapung di Air",
      scope: "universal",
      requires: {},
      intent: "idle_loop",
      tags: ["idle", "boat", "water", "mengapung"],
      durationSec: 3.4,
      loop: true,
      tracks: [
        {
          target: "root",
          channel: "rotateDeg",
          keys: [
            [0, [0, 0, 0], "easeInOut"],
            [0.85, [1.8, 0, 2.5], "easeInOut"],
            [2.55, [-1.8, 0, -2.5], "easeInOut"],
            [3.4, [0, 0, 0], "linear"],
          ],
        },
        {
          target: "root",
          channel: "translate",
          unit: "h",
          keys: [
            [0, [0, 0, 0], "easeInOut"],
            [1.7, [0, 0.012, 0], "easeInOut"],
            [3.4, [0, 0, 0], "linear"],
          ],
        },
      ],
    },
    {
      id: "sway-loop",
      titleEn: "Breeze Sway Loop",
      titleId: "Bergoyang Tertiup Angin",
      scope: "universal",
      requires: {},
      intent: "idle_loop",
      tags: ["idle", "sway", "plant", "tree", "bergoyang"],
      durationSec: 3.2,
      loop: true,
      tracks: [
        {
          target: "root",
          channel: "rotateDeg",
          keys: [
            [0, [0, 0, 0], "easeInOut"],
            [0.8, [1.2, 0, 3.5], "easeInOut"],
            [2.4, [-1.2, 0, -3.5], "easeInOut"],
            [3.2, [0, 0, 0], "linear"],
          ],
        },
      ],
    },
    {
      id: "breathe-pulse-loop",
      titleEn: "Breathing Pulse Loop",
      titleId: "Denyut Bernapas",
      scope: "universal",
      requires: {},
      intent: "idle_loop",
      tags: ["idle", "pulse", "lantern", "glow", "denyut"],
      durationSec: 2.4,
      loop: true,
      tracks: [
        {
          target: "root",
          channel: "scale",
          keys: [
            [0, [1, 1, 1], "easeInOut"],
            [1.2, [1.03, 1.045, 1.03], "easeInOut"],
            [2.4, [1, 1, 1], "linear"],
          ],
        },
      ],
    },
    {
      id: "hinge-open",
      titleEn: "Open Hinges",
      titleId: "Buka Engsel",
      scope: "role",
      requires: { roles: ["hinge"] },
      intent: "action",
      tags: ["open", "door", "lid", "buka", "pintu"],
      durationSec: 1.1,
      loop: false,
      tracks: [
        {
          target: "role:hinge",
          channel: "norm",
          keys: [
            [0, 0, "easeInOut"],
            [1.1, 1, "linear"],
          ],
        },
      ],
    },
    {
      id: "hinge-close-slam",
      titleEn: "Close Hinges (Soft Slam)",
      titleId: "Tutup Engsel (Membanting Halus)",
      scope: "role",
      requires: { roles: ["hinge"] },
      intent: "action",
      tags: ["close", "door", "lid", "tutup"],
      durationSec: 0.9,
      loop: false,
      tracks: [
        {
          target: "role:hinge",
          channel: "norm",
          keys: [
            [0, 1, "bounce"],
            [0.9, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "slide-open",
      titleEn: "Extend Slides",
      titleId: "Tarik Laci / Slider",
      scope: "role",
      requires: { roles: ["slide"] },
      intent: "action",
      tags: ["open", "drawer", "tray", "laci"],
      durationSec: 0.8,
      loop: false,
      tracks: [
        {
          target: "role:slide",
          channel: "norm",
          keys: [
            [0, 0, "easeOut"],
            [0.8, 1, "linear"],
          ],
        },
      ],
    },
    {
      id: "slide-close",
      titleEn: "Retract Slides",
      titleId: "Dorong Laci / Slider",
      scope: "role",
      requires: { roles: ["slide"] },
      intent: "action",
      tags: ["close", "drawer", "tray", "laci"],
      durationSec: 0.7,
      loop: false,
      tracks: [
        {
          target: "role:slide",
          channel: "norm",
          keys: [
            [0, 1, "easeInOut"],
            [0.7, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "spin-loop",
      titleEn: "Continuous Spin Loop",
      titleId: "Putaran Terus-Menerus",
      scope: "role",
      requires: { roles: ["spin"] },
      intent: "idle_loop",
      tags: ["spin", "wheel", "fan", "roda", "kipas"],
      durationSec: 2,
      loop: true,
      tracks: [
        {
          target: "role:spin",
          channel: "norm",
          keys: [
            [0, 0, "linear"],
            [2, 1, "linear"],
          ],
        },
      ],
    },
    {
      id: "yaw-scan-loop",
      titleEn: "Pan Scan Loop",
      titleId: "Memindai Kiri-Kanan",
      scope: "role",
      requires: { roles: ["yaw"] },
      intent: "idle_loop",
      tags: ["scan", "pan", "turret", "pindai"],
      durationSec: 6,
      loop: true,
      tracks: [
        {
          target: "role:yaw",
          channel: "norm",
          keys: [
            [0, 0, "easeInOut"],
            [1.5, 0.6, "easeInOut"],
            [3, 0, "easeInOut"],
            [4.5, -0.6, "easeInOut"],
            [6, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "pitch-nod",
      titleEn: "Tilt Nod",
      titleId: "Angguk Miring",
      scope: "role",
      requires: { roles: ["pitch"] },
      intent: "gesture",
      tags: ["tilt", "nod", "lamp", "angguk"],
      durationSec: 1.2,
      loop: false,
      tracks: [
        {
          target: "role:pitch",
          channel: "norm",
          keys: [
            [0, 0, "easeInOut"],
            [0.5, 0.5, "easeInOut"],
            [0.8, 0.5, "easeInOut"],
            [1.2, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "roll-dial-turn",
      titleEn: "Dial Turn",
      titleId: "Putar Kenop",
      scope: "role",
      requires: { roles: ["roll"] },
      intent: "gesture",
      tags: ["dial", "knob", "kenop"],
      durationSec: 1,
      loop: false,
      tracks: [
        {
          target: "role:roll",
          channel: "norm",
          keys: [
            [0, 0, "easeInOut"],
            [0.45, 0.5, "easeInOut"],
            [0.6, 0.5, "easeInOut"],
            [1, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "steer-weave-loop",
      titleEn: "Steering Weave Loop",
      titleId: "Kemudi Berkelok",
      scope: "role",
      requires: { roles: ["steer"] },
      intent: "idle_loop",
      tags: ["steer", "drive", "kemudi"],
      durationSec: 3,
      loop: true,
      tracks: [
        {
          target: "role:steer",
          channel: "norm",
          keys: [
            [0, 0, "easeInOut"],
            [0.75, 0.5, "easeInOut"],
            [2.25, -0.5, "easeInOut"],
            [3, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "press-click",
      titleEn: "Button Press Click",
      titleId: "Tekan Tombol",
      scope: "role",
      requires: { roles: ["press"] },
      intent: "action",
      tags: ["press", "button", "click", "tekan"],
      durationSec: 0.3,
      loop: false,
      tracks: [
        {
          target: "role:press",
          channel: "norm",
          keys: [
            [0, 0, "easeIn"],
            [0.08, 1, "easeOut"],
            [0.3, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "flex-sway-loop",
      titleEn: "Flexible Sway Loop",
      titleId: "Lentur Bergoyang",
      scope: "role",
      requires: { roles: ["flex"] },
      intent: "idle_loop",
      tags: ["flex", "tail", "antenna", "stem", "lentur"],
      durationSec: 2.6,
      loop: true,
      tracks: [
        {
          target: "role:flex",
          channel: "norm",
          keys: [
            [0, 0, "easeInOut"],
            [0.65, 0.35, "easeInOut"],
            [1.95, -0.35, "easeInOut"],
            [2.6, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "humanoid-idle-breathe-loop",
      titleEn: "Idle Breathing",
      titleId: "Diam Bernapas",
      scope: "humanoid",
      requires: { rig: "humanoid" },
      intent: "idle_loop",
      tags: ["idle", "breathe", "stand", "diam"],
      durationSec: 3.2,
      loop: true,
      tracks: [
        {
          target: "joint:spine_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [1.6, 0.03, "easeInOut"],
            [3.2, 0, "linear"],
          ],
        },
        {
          target: "joint:hips_height",
          channel: "value",
          unit: "h",
          keys: [
            [0, 0, "easeInOut"],
            [1.6, -0.004, "easeInOut"],
            [3.2, 0, "linear"],
          ],
        },
        {
          target: "joint:shoulder_l_abduct",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [1.6, 0.03, "easeInOut"],
            [3.2, 0, "linear"],
          ],
        },
        {
          target: "joint:shoulder_r_abduct",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [1.6, 0.03, "easeInOut"],
            [3.2, 0, "linear"],
          ],
        },
        {
          target: "joint:head_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [1.6, -0.02, "easeInOut"],
            [3.2, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "humanoid-nod-yes",
      titleEn: "Nod Yes",
      titleId: "Mengangguk Setuju",
      scope: "humanoid",
      requires: { rig: "humanoid" },
      intent: "gesture",
      tags: ["nod", "yes", "agree", "angguk", "setuju"],
      durationSec: 1.1,
      loop: false,
      tracks: [
        {
          target: "joint:head_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.25, 0.32, "easeInOut"],
            [0.5, 0.02, "easeInOut"],
            [0.75, 0.28, "easeInOut"],
            [1.1, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "humanoid-shake-no",
      titleEn: "Shake Head No",
      titleId: "Menggeleng",
      scope: "humanoid",
      requires: { rig: "humanoid" },
      intent: "gesture",
      tags: ["no", "disagree", "shake", "geleng", "tidak"],
      durationSec: 1.2,
      loop: false,
      tracks: [
        {
          target: "joint:neck_yaw",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.25, 0.42, "easeInOut"],
            [0.55, -0.42, "easeInOut"],
            [0.85, 0.3, "easeInOut"],
            [1.2, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "humanoid-look-around-loop",
      titleEn: "Curious Look Around",
      titleId: "Menoleh Penasaran",
      scope: "humanoid",
      requires: { rig: "humanoid" },
      intent: "idle_loop",
      tags: ["look", "curious", "search", "menoleh"],
      durationSec: 5,
      loop: true,
      tracks: [
        {
          target: "joint:neck_yaw",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [1.25, 0.85, "easeInOut"],
            [2.5, 0, "easeInOut"],
            [3.75, -0.85, "easeInOut"],
            [5, 0, "linear"],
          ],
        },
        {
          target: "joint:head_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [1.25, -0.08, "easeInOut"],
            [2.5, 0, "easeInOut"],
            [3.75, -0.08, "easeInOut"],
            [5, 0, "linear"],
          ],
        },
        {
          target: "joint:spine_twist",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [1.25, 0.18, "easeInOut"],
            [2.5, 0, "easeInOut"],
            [3.75, -0.18, "easeInOut"],
            [5, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "humanoid-wave-right",
      titleEn: "Wave Hello (Right Hand)",
      titleId: "Melambai (Tangan Kanan)",
      scope: "humanoid",
      requires: { rig: "humanoid" },
      intent: "gesture",
      tags: ["wave", "hello", "greet", "lambai", "halo"],
      durationSec: 2.4,
      loop: false,
      tracks: [
        {
          target: "joint:shoulder_r_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.5, 2.6, "linear"],
            [1.9, 2.6, "easeInOut"],
            [2.4, 0, "linear"],
          ],
        },
        {
          target: "joint:shoulder_r_abduct",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.5, 0.3, "easeInOut"],
            [0.8, 0.6, "easeInOut"],
            [1.1, 0.15, "easeInOut"],
            [1.4, 0.6, "easeInOut"],
            [1.7, 0.15, "easeInOut"],
            [1.9, 0.3, "easeInOut"],
            [2.4, 0, "linear"],
          ],
        },
        {
          target: "joint:elbow_r_bend",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.5, 0.5, "linear"],
            [1.9, 0.5, "easeInOut"],
            [2.4, 0, "linear"],
          ],
        },
        {
          target: "joint:neck_yaw",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.5, -0.15, "linear"],
            [1.9, -0.15, "easeInOut"],
            [2.4, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "humanoid-cheer-arms-up",
      titleEn: "Cheer Arms Up",
      titleId: "Bersorak Angkat Tangan",
      scope: "humanoid",
      requires: { rig: "humanoid" },
      intent: "gesture",
      tags: ["cheer", "celebrate", "victory", "sorak", "rayakan"],
      durationSec: 1.6,
      loop: false,
      tracks: [
        {
          target: "joint:shoulder_l_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeOut"],
            [0.4, 2.85, "linear"],
            [1.2, 2.85, "easeInOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:shoulder_r_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeOut"],
            [0.4, 2.85, "linear"],
            [1.2, 2.85, "easeInOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:shoulder_l_abduct",
          channel: "value",
          keys: [
            [0, 0, "easeOut"],
            [0.4, 0.35, "linear"],
            [1.2, 0.35, "easeInOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:shoulder_r_abduct",
          channel: "value",
          keys: [
            [0, 0, "easeOut"],
            [0.4, 0.35, "linear"],
            [1.2, 0.35, "easeInOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:elbow_l_bend",
          channel: "value",
          keys: [
            [0, 0, "easeOut"],
            [0.4, 0.15, "linear"],
            [1.2, 0.15, "easeInOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:elbow_r_bend",
          channel: "value",
          keys: [
            [0, 0, "easeOut"],
            [0.4, 0.15, "linear"],
            [1.2, 0.15, "easeInOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:spine_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.4, -0.15, "linear"],
            [1.2, -0.15, "easeInOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:knee_l_bend",
          channel: "value",
          keys: [
            [0, 0, "easeOut"],
            [0.15, 0.5, "easeInOut"],
            [0.4, 0, "linear"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:knee_r_bend",
          channel: "value",
          keys: [
            [0, 0, "easeOut"],
            [0.15, 0.5, "easeInOut"],
            [0.4, 0, "linear"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:hip_l_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeOut"],
            [0.15, 0.25, "easeInOut"],
            [0.4, 0, "linear"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:hip_r_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeOut"],
            [0.15, 0.25, "easeInOut"],
            [0.4, 0, "linear"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:ankle_l_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeOut"],
            [0.15, 0.25, "easeInOut"],
            [0.4, 0, "linear"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:ankle_r_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeOut"],
            [0.15, 0.25, "easeInOut"],
            [0.4, 0, "linear"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:hips_height",
          channel: "value",
          unit: "h",
          keys: [
            [0, 0, "easeOut"],
            [0.15, -0.0137, "easeInOut"],
            [0.4, 0.015, "easeInOut"],
            [0.6, 0, "linear"],
            [1.6, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "humanoid-bow",
      titleEn: "Polite Bow",
      titleId: "Membungkuk Hormat",
      scope: "humanoid",
      requires: { rig: "humanoid" },
      intent: "gesture",
      tags: ["bow", "respect", "thanks", "bungkuk", "hormat"],
      durationSec: 2.2,
      loop: false,
      tracks: [
        {
          target: "joint:spine_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.7, 0.7, "linear"],
            [1.4, 0.7, "easeInOut"],
            [2.2, 0, "linear"],
          ],
        },
        {
          target: "joint:head_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.7, 0.25, "linear"],
            [1.4, 0.25, "easeInOut"],
            [2.2, 0, "linear"],
          ],
        },
        {
          target: "joint:shoulder_l_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.7, -0.6, "linear"],
            [1.4, -0.6, "easeInOut"],
            [2.2, 0, "linear"],
          ],
        },
        {
          target: "joint:shoulder_r_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.7, -0.6, "linear"],
            [1.4, -0.6, "easeInOut"],
            [2.2, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "humanoid-squat-dip",
      titleEn: "Squat Dip",
      titleId: "Jongkok Setengah",
      scope: "humanoid",
      requires: { rig: "humanoid" },
      intent: "action",
      tags: ["squat", "crouch", "dip", "jongkok"],
      durationSec: 1.6,
      loop: false,
      tracks: [
        {
          target: "joint:knee_l_bend",
          channel: "value",
          keys: [
            [0, 0, "easeIn"],
            [0.275, 0.5, "easeOut"],
            [0.55, 1, "linear"],
            [0.95, 1, "easeIn"],
            [1.275, 0.5, "easeOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:knee_r_bend",
          channel: "value",
          keys: [
            [0, 0, "easeIn"],
            [0.275, 0.5, "easeOut"],
            [0.55, 1, "linear"],
            [0.95, 1, "easeIn"],
            [1.275, 0.5, "easeOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:hip_l_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeIn"],
            [0.275, 0.25, "easeOut"],
            [0.55, 0.5, "linear"],
            [0.95, 0.5, "easeIn"],
            [1.275, 0.25, "easeOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:hip_r_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeIn"],
            [0.275, 0.25, "easeOut"],
            [0.55, 0.5, "linear"],
            [0.95, 0.5, "easeIn"],
            [1.275, 0.25, "easeOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:ankle_l_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeIn"],
            [0.275, 0.25, "easeOut"],
            [0.55, 0.5, "linear"],
            [0.95, 0.5, "easeIn"],
            [1.275, 0.25, "easeOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:ankle_r_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeIn"],
            [0.275, 0.25, "easeOut"],
            [0.55, 0.5, "linear"],
            [0.95, 0.5, "easeIn"],
            [1.275, 0.25, "easeOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:hips_height",
          channel: "value",
          unit: "h",
          keys: [
            [0, 0, "easeIn"],
            [0.275, -0.0137, "easeOut"],
            [0.55, -0.054, "linear"],
            [0.95, -0.054, "easeIn"],
            [1.275, -0.0137, "easeOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:spine_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.55, 0.25, "linear"],
            [0.95, 0.25, "easeInOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:shoulder_l_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.55, 1.2, "linear"],
            [0.95, 1.2, "easeInOut"],
            [1.6, 0, "linear"],
          ],
        },
        {
          target: "joint:shoulder_r_pitch",
          channel: "value",
          keys: [
            [0, 0, "easeInOut"],
            [0.55, 1.2, "linear"],
            [0.95, 1.2, "easeInOut"],
            [1.6, 0, "linear"],
          ],
        },
      ],
    },
    {
      id: "humanoid-walk-in-place-loop",
      titleEn: "Walk In Place Loop",
      titleId: "Jalan di Tempat",
      scope: "humanoid",
      requires: { rig: "humanoid" },
      intent: "locomotion",
      tags: ["walk", "step", "locomotion", "jalan"],
      durationSec: 1,
      loop: true,
      tracks: [
        {
          target: "joint:hip_l_pitch",
          channel: "value",
          keys: [
            [0, 0.3, "easeInOut"],
            [0.5, -0.3, "easeInOut"],
            [1, 0.3, "linear"],
          ],
        },
        {
          target: "joint:hip_r_pitch",
          channel: "value",
          keys: [
            [0, -0.3, "easeInOut"],
            [0.5, 0.3, "easeInOut"],
            [1, -0.3, "linear"],
          ],
        },
        {
          target: "joint:knee_l_bend",
          channel: "value",
          keys: [
            [0, 0.1, "easeInOut"],
            [0.5, 0.2, "easeInOut"],
            [0.75, 0.9, "easeInOut"],
            [0.9, 0.55, "easeInOut"],
            [1, 0.1, "linear"],
          ],
        },
        {
          target: "joint:knee_r_bend",
          channel: "value",
          keys: [
            [0, 0.2, "easeInOut"],
            [0.25, 0.9, "easeInOut"],
            [0.4, 0.55, "easeInOut"],
            [0.5, 0.1, "easeInOut"],
            [1, 0.2, "linear"],
          ],
        },
        {
          target: "joint:ankle_l_pitch",
          channel: "value",
          keys: [
            [0, -0.2, "easeInOut"],
            [0.25, 0.15, "easeInOut"],
            [0.5, 0.5, "easeInOut"],
            [0.75, 0.5, "easeInOut"],
            [0.9, 0.27, "easeInOut"],
            [1, -0.2, "linear"],
          ],
        },
        {
          target: "joint:ankle_r_pitch",
          channel: "value",
          keys: [
            [0, 0.5, "easeInOut"],
            [0.25, 0.5, "easeInOut"],
            [0.4, 0.27, "easeInOut"],
            [0.5, -0.2, "easeInOut"],
            [0.75, 0.15, "easeInOut"],
            [1, 0.5, "linear"],
          ],
        },
        {
          target: "joint:shoulder_l_pitch",
          channel: "value",
          keys: [
            [0, -0.3, "easeInOut"],
            [0.5, 0.3, "easeInOut"],
            [1, -0.3, "linear"],
          ],
        },
        {
          target: "joint:shoulder_r_pitch",
          channel: "value",
          keys: [
            [0, 0.3, "easeInOut"],
            [0.5, -0.3, "easeInOut"],
            [1, 0.3, "linear"],
          ],
        },
        {
          target: "joint:elbow_l_bend",
          channel: "value",
          keys: [
            [0, 0.3, "linear"],
            [1, 0.3, "linear"],
          ],
        },
        {
          target: "joint:elbow_r_bend",
          channel: "value",
          keys: [
            [0, 0.3, "linear"],
            [1, 0.3, "linear"],
          ],
        },
        {
          target: "joint:hips_height",
          channel: "value",
          unit: "h",
          keys: [
            [0, -0.0143, "easeInOut"],
            [0.25, -0.0024, "easeInOut"],
            [0.5, -0.0143, "easeInOut"],
            [0.75, -0.0024, "easeInOut"],
            [1, -0.0143, "linear"],
          ],
        },
        {
          target: "joint:spine_twist",
          channel: "value",
          keys: [
            [0, 0.06, "easeInOut"],
            [0.5, -0.06, "easeInOut"],
            [1, 0.06, "linear"],
          ],
        },
      ],
    },
  ],
};

export const STARTER_MOTION_LIBRARY: MotionLibraryV1 =
  MotionLibraryV1Schema.parse(RAW_STARTER_MOTION_LIBRARY);

export const STARTER_MOTION_CLIPS: readonly MotionClipSpec[] = STARTER_MOTION_LIBRARY.clips;

const customMotionClipsMap = new Map<string, MotionClipSpec>();

export function registerCustomMotionClips(clips: readonly MotionClipSpec[]): void {
  for (const clip of clips) {
    customMotionClipsMap.set(clip.id, clip);
  }
}

export function registerCustomMotionLibraries(libraries: readonly MotionLibraryV1[]): void {
  for (const lib of libraries) {
    registerCustomMotionClips(lib.clips);
  }
}

export function removeCustomMotionClip(clipId: string): void {
  customMotionClipsMap.delete(clipId);
}

export function clearCustomMotionClips(): void {
  customMotionClipsMap.clear();
}

export function getCustomMotionClips(): MotionClipSpec[] {
  return [...customMotionClipsMap.values()];
}

export function getAllAvailableMotionClips(): MotionClipSpec[] {
  if (customMotionClipsMap.size === 0) {
    return [...STARTER_MOTION_CLIPS];
  }
  const merged = new Map<string, MotionClipSpec>();
  for (const c of STARTER_MOTION_CLIPS) {
    merged.set(c.id, c);
  }
  for (const [id, c] of customMotionClipsMap) {
    merged.set(id, c);
  }
  return [...merged.values()];
}

export function findMotionClipById(clipId: string): MotionClipSpec | undefined {
  return customMotionClipsMap.get(clipId) ?? STARTER_MOTION_CLIPS.find((c) => c.id === clipId);
}

export function normalizeAssetIdSlug(assetId: string): string {
  return assetId.trim().toLowerCase().replace(/^bank-/, "");
}

export function isHumanoidAssetMetadata(options: {
  rig?: FoundryRigContract;
  jointIds?: readonly string[];
  tags?: readonly string[];
}): boolean {
  if (options.rig?.kind === "humanoid") return true;
  if (options.rig?.kind === "static" || options.rig?.kind === "mechanism") return false;
  const joints = options.jointIds ?? [];
  if (joints.length < 8) return false;
  const hasShoulder = joints.some((j) => /^shoulder_(?:l|r|left|right)\b/i.test(j));
  const hasElbow = joints.some((j) => /^elbow_(?:l|r|left|right)\b/i.test(j));
  const hasHip = joints.some((j) => /^hip_(?:l|r|left|right)\b/i.test(j));
  const hasKnee = joints.some((j) => /^knee_(?:l|r|left|right)\b/i.test(j));
  return hasShoulder && hasElbow && hasHip && hasKnee;
}

export function isMotionClipCompatibleWithAsset(
  clip: MotionClipSpec,
  asset: {
    id: string;
    rig?: FoundryRigContract;
    joints?: readonly string[];
    tags?: readonly string[];
  },
  overrideJointIds?: readonly string[],
): boolean {
  const joints = overrideJointIds ?? asset.joints ?? [];
  if (clip.scope === "universal") return true;
  if (clip.scope === "humanoid") {
    return isHumanoidAssetMetadata({
      rig: asset.rig,
      jointIds: joints,
      tags: asset.tags,
    });
  }
  if (clip.scope === "asset") {
    if (!clip.requires.assetId) return false;
    return normalizeAssetIdSlug(asset.id) === normalizeAssetIdSlug(clip.requires.assetId);
  }
  if (clip.scope === "role") {
    const reqRoles = clip.requires.roles ?? [];
    if (reqRoles.length === 0) return false;
    const presentRoles = new Set<string>();
    for (const jId of joints) {
      const r = extractMechanismRoleSuffix(jId);
      if (r) presentRoles.add(r);
    }
    return reqRoles.every((r) => presentRoles.has(r));
  }
  return false;
}

export function getCompatibleMotionClipsForAsset(
  asset: {
    id: string;
    rig?: FoundryRigContract;
    joints?: readonly string[];
    tags?: readonly string[];
  },
  overrideJointIds?: readonly string[],
): MotionClipSpec[] {
  return getAllAvailableMotionClips().filter((clip) =>
    isMotionClipCompatibleWithAsset(clip, asset, overrideJointIds),
  );
}
