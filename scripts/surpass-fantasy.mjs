const BASE_AND_EXPANSION_COLLEGES = [
  "Air Spells",
  "Animal Spells",
  "Body Control Spells",
  "Communication and Empathy Spells",
  "Earth Spells",
  "Enchantment Spells",
  "Fire Spells",
  "Food Spells",
  "Gate Spells",
  "Healing Spells",
  "Illusion Spells",
  "Knowledge Spells",
  "Light and Darkness Spells",
  "Making and Breaking Spells",
  "Meta-Spells",
  "Mind Control Spells",
  "Movement Spells",
  "Necromantic Spells",
  "Plant Spells",
  "Protection and Warning Spells",
  "Sound Spells",
  "Water Spells",
  "Weather Spells"
];

const COLLEGE_SYNONYMS = {
  "air": "Air Spells",
  "air spells": "Air Spells",
  "animal": "Animal Spells",
  "animal spells": "Animal Spells",
  "body control": "Body Control Spells",
  "body control spells": "Body Control Spells",
  "communication and empathy": "Communication and Empathy Spells",
  "communication and empathy spells": "Communication and Empathy Spells",
  "earth": "Earth Spells",
  "earth spells": "Earth Spells",
  "enchantment": "Enchantment Spells",
  "enchantment spells": "Enchantment Spells",
  "fire": "Fire Spells",
  "fire spells": "Fire Spells",
  "food": "Food Spells",
  "food spells": "Food Spells",
  "gate": "Gate Spells",
  "gate spells": "Gate Spells",
  "healing": "Healing Spells",
  "healing spells": "Healing Spells",
  "illusion": "Illusion Spells",
  "illusion spells": "Illusion Spells",
  "knowledge": "Knowledge Spells",
  "knowledge spells": "Knowledge Spells",
  "light and darkness": "Light and Darkness Spells",
  "light and darkness spells": "Light and Darkness Spells",
  "making and breaking": "Making and Breaking Spells",
  "making and breaking spells": "Making and Breaking Spells",
  "meta": "Meta-Spells",
  "meta spells": "Meta-Spells",
  "meta-spells": "Meta-Spells",
  "mind control": "Mind Control Spells",
  "mind control spells": "Mind Control Spells",
  "movement": "Movement Spells",
  "movement spells": "Movement Spells",
  "necromantic": "Necromantic Spells",
  "necromantic spells": "Necromantic Spells",
  "plant": "Plant Spells",
  "plant spells": "Plant Spells",
  "protection and warning": "Protection and Warning Spells",
  "protection and warning spells": "Protection and Warning Spells",
  "sound": "Sound Spells",
  "sound spells": "Sound Spells",
  "water": "Water Spells",
  "water spells": "Water Spells",
  "weather": "Weather Spells",
  "weather spells": "Weather Spells"
};

function clean(value) {
  return String(value ?? "").trim();
}

function normalizeCollegeName(value) {
  const raw = clean(value);
  if (!raw) return "Meta-Spells";
  const normalized = COLLEGE_SYNONYMS[raw.toLowerCase()];
  return normalized || raw;
}

function collegePlainName(value) {
  const canonical = normalizeCollegeName(value);
  if (canonical === "Meta-Spells") return "Meta";
  return canonical.replace(/ Spells$/i, "");
}

function itemIsOwnedByActor(item) {
  return !!item?.parent && item.parent.documentName === "Actor";
}

function getSkillSpecialty(skill) {
  return clean(skill?.system?.specialty);
}

function findMatchingCollegeSkill(actor, collegeValue) {
  if (!actor?.items) return null;
  const canonical = normalizeCollegeName(collegeValue);
  const plain = collegePlainName(canonical).toLowerCase();
  const canonicalLower = canonical.toLowerCase();

  const skills = actor.items.filter(i => i.type === "skill");
  if (!skills.length) return null;

  const exactThaumatology = skills.find(skill => {
    if (clean(skill.name).toLowerCase() !== "thaumatology") return false;
    const spec = getSkillSpecialty(skill).toLowerCase();
    return spec === plain || spec === canonicalLower;
  });
  if (exactThaumatology) return exactThaumatology;

  const exactCollegeName = skills.find(skill => {
    const n = clean(skill.name).toLowerCase();
    return n === plain || n === canonicalLower;
  });
  if (exactCollegeName) return exactCollegeName;

  const specialtyMatch = skills.find(skill => {
    const spec = getSkillSpecialty(skill).toLowerCase();
    return spec === plain || spec === canonicalLower;
  });
  if (specialtyMatch) return specialtyMatch;

  return null;
}

function applySpellSourceNormalization(item, data) {
  if (item?.type !== "spell") return;
  const sourceCollege = foundry.utils.getProperty(data, "system.college") ?? item?.system?.college ?? "";
  const canonicalCollege = normalizeCollegeName(sourceCollege);
  item.updateSource({ "system.college": canonicalCollege });

  if (!itemIsOwnedByActor(item)) return;
  const incomingLink = clean(foundry.utils.getProperty(data, "system.collegeLink") ?? item?.system?.collegeLink);
  if (incomingLink) return;
  const actor = item.parent;
  const skill = findMatchingCollegeSkill(actor, canonicalCollege);
  if (skill) item.updateSource({ "system.collegeLink": skill.id });
}

async function relinkActorSpellColleges(actor) {
  if (!actor?.items) return;
  const updates = [];
  for (const spell of actor.items.filter(i => i.type === "spell")) {
    const canonical = normalizeCollegeName(spell.system?.college);
    const currentLink = clean(spell.system?.collegeLink);
    const linkedSkill = currentLink ? actor.items.get(currentLink) : null;
    const linkedIsValid = linkedSkill?.type === "skill";
    const preferred = findMatchingCollegeSkill(actor, canonical);
    const desiredLink = preferred?.id || "";

    const update = {};
    if (clean(spell.system?.college) !== canonical) update["system.college"] = canonical;
    if (desiredLink && desiredLink !== currentLink) update["system.collegeLink"] = desiredLink;
    else if (!desiredLink && !linkedIsValid && currentLink) update["system.collegeLink"] = "";

    if (Object.keys(update).length) {
      update._id = spell.id;
      updates.push(update);
    }
  }

  if (updates.length) {
    await actor.updateEmbeddedDocuments("Item", updates, { surpassFantasyRelink: true });
  }
}

function patchSpellCollegeSelect(html, currentValue) {
  const select = html.find('select[name="system.college"]');
  if (!select.length) return;

  const canonicalCurrent = normalizeCollegeName(currentValue || select.val());
  const values = [...BASE_AND_EXPANSION_COLLEGES];
  if (!values.includes(canonicalCurrent)) values.push(canonicalCurrent);

  select.empty();
  for (const value of values) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    if (value === canonicalCurrent) option.selected = true;
    select[0].appendChild(option);
  }
}

Hooks.once("init", () => {
  const mod = game.modules.get("surpass-fantasy");
  if (mod) {
    mod.api = {
      colleges: [...BASE_AND_EXPANSION_COLLEGES],
      normalizeCollegeName,
      collegePlainName,
      findMatchingCollegeSkill,
      relinkActorSpellColleges
    };
  }
});

Hooks.on("preCreateItem", (item, data) => {
  if (game.system?.id !== "surpass") return;
  applySpellSourceNormalization(item, data);
});

Hooks.on("preUpdateItem", (item, changes) => {
  if (game.system?.id !== "surpass") return;
  if (item?.type !== "spell") return;
  const currentCollege = clean(foundry.utils.getProperty(changes, "system.college") ?? item.system?.college);
  const canonicalCollege = normalizeCollegeName(currentCollege);
  if (currentCollege !== canonicalCollege) foundry.utils.setProperty(changes, "system.college", canonicalCollege);

  if (!itemIsOwnedByActor(item)) return;
  const incomingLink = foundry.utils.getProperty(changes, "system.collegeLink");
  if (clean(incomingLink ?? "")) return;
  const actor = item.parent;
  const skill = findMatchingCollegeSkill(actor, canonicalCollege);
  if (skill) foundry.utils.setProperty(changes, "system.collegeLink", skill.id);
});

Hooks.on("createItem", async (item, _options, userId) => {
  if (game.system?.id !== "surpass") return;
  if (!game.user?.isGM || game.user.id !== userId) return;
  if (!itemIsOwnedByActor(item)) return;

  if (item.type === "spell" || item.type === "skill") {
    await relinkActorSpellColleges(item.parent);
  }
});

Hooks.on("updateItem", async (item, _changes, options, userId) => {
  if (game.system?.id !== "surpass") return;
  if (!game.user?.isGM || game.user.id !== userId) return;
  if (options?.surpassFantasyRelink) return;
  if (!itemIsOwnedByActor(item)) return;

  if (item.type === "spell" || item.type === "skill") {
    await relinkActorSpellColleges(item.parent);
  }
});

Hooks.on("renderItemSheet", (app, html) => {
  if (game.system?.id !== "surpass") return;
  const item = app?.item;
  if (item?.type !== "spell") return;
  patchSpellCollegeSelect(html, item.system?.college);
});
