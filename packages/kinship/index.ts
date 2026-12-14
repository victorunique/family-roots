import type { Person } from "../domain";
import { ends, type Graph, type Relation } from "../domain/graph";
import { bounds } from "../domain/date";
export const ruleVersion = "1.0-draft";
type Arc = { to: string; dir: "u" | "d" | "p" | "s"; edge: Relation };
type Path = { people: string[]; steps: Arc[] };
type Term = [string, string, string, string?, string?];
const lexicon: Record<string, Term> = {
  self: ["自己", "zì jǐ", "Self"],
  father: ["父亲", "fù qīn", "Father", "爸爸", "Dad"],
  mother: ["母亲", "mǔ qīn", "Mother", "妈妈", "Mum"],
  parent: ["父母", "fù mǔ", "Parent"],
  son: ["儿子", "ér zi", "Son"],
  daughter: ["女儿", "nǚ ér", "Daughter"],
  child: ["子女", "zǐ nǚ", "Child"],
  husband: ["丈夫", "zhàng fu", "Husband"],
  wife: ["妻子", "qī zi", "Wife"],
  spouse: ["配偶", "pèi ǒu", "Spouse"],
  partner: ["伴侣", "bàn lǚ", "Partner"],
  former: ["前配偶", "qián pèi ǒu", "Former spouse"],
  past: ["曾经的伴侣", "céng jīng de bàn lǚ", "Former partner"],
  widowed: ["已故伴侣关系", "yǐ gù bàn lǚ guān xì", "Widowed partnership"],
  separated: ["分居伴侣", "fēn jū bàn lǚ", "Separated partner"],
  brother: ["兄弟", "xiōng dì", "Brother"],
  sister: ["姐妹", "jiě mèi", "Sister"],
  sibling: ["兄弟姐妹", "xiōng dì jiě mèi", "Sibling"],
  olderbrother: ["哥哥", "gē ge", "Older brother"],
  youngerbrother: ["弟弟", "dì di", "Younger brother"],
  oldersister: ["姐姐", "jiě jie", "Older sister"],
  youngersister: ["妹妹", "mèi mei", "Younger sister"],
  paternalgrandfather: [
    "祖父",
    "zǔ fù",
    "Paternal grandfather",
    "爷爷",
    "Grandad",
  ],
  paternalgrandmother: [
    "祖母",
    "zǔ mǔ",
    "Paternal grandmother",
    "奶奶",
    "Gran",
  ],
  maternalgrandfather: [
    "外祖父",
    "wài zǔ fù",
    "Maternal grandfather",
    "外公",
    "Grandad",
  ],
  maternalgrandmother: [
    "外祖母",
    "wài zǔ mǔ",
    "Maternal grandmother",
    "外婆 / 姥姥",
    "Gran",
  ],
  grandfather: ["祖辈男性", "zǔ bèi nán xìng", "Grandfather"],
  grandmother: ["祖辈女性", "zǔ bèi nǚ xìng", "Grandmother"],
  grandparent: ["祖辈", "zǔ bèi", "Grandparent"],
  grandson: ["孙子", "sūn zi", "Grandson"],
  granddaughter: ["孙女", "sūn nǚ", "Granddaughter"],
  grandchild: ["孙辈", "sūn bèi", "Grandchild"],
  paternalolderuncle: [
    "伯父",
    "bó fù",
    "Paternal uncle (father’s elder brother)",
    "伯伯",
    "Uncle",
  ],
  paternalyoungeruncle: [
    "叔父",
    "shū fù",
    "Paternal uncle (father’s younger brother)",
    "叔叔",
    "Uncle",
  ],
  paternaluncle: ["伯父或叔父", "bó fù / shū fù", "Paternal uncle"],
  paternalaunt: ["姑母", "gū mǔ", "Paternal aunt", "姑姑", "Auntie"],
  maternaluncle: ["舅父", "jiù fù", "Maternal uncle", "舅舅", "Uncle"],
  maternalaunt: ["姨母", "yí mǔ", "Maternal aunt", "阿姨", "Auntie"],
  uncle: ["父母的兄弟", "fù mǔ de xiōng dì", "Uncle"],
  aunt: ["父母的姐妹", "fù mǔ de jiě mèi", "Aunt"],
  parentsibling: [
    "父母的兄弟姐妹",
    "fù mǔ de xiōng dì jiě mèi",
    "Parent’s sibling",
  ],
  nephew: ["侄子", "zhí zi", "Nephew"],
  niece: ["侄女", "zhí nǚ", "Niece"],
  sisternephew: ["外甥", "wài sheng", "Nephew"],
  sisterniece: ["外甥女", "wài sheng nǚ", "Niece"],
  nibling: ["兄弟姐妹的子女", "xiōng dì jiě mèi de zǐ nǚ", "Sibling’s child"],
  guardian: ["监护人", "jiān hù rén", "Guardian"],
  ward: ["被监护人", "bèi jiān hù rén", "Ward"],
  cousin: ["堂表亲", "táng biǎo qīn", "First cousin"],
  biaogu: ["表姑", "biǎo gū", "First cousin once removed", "表姑妈", "Auntie"],
  biaozhinv: ["表侄女", "biǎo zhí nǚ", "First cousin once removed"],
  chain: ["亲属路径", "qīn shǔ lù jìng", "Family connection"],
};
const gender = (p: Person) =>
  p.gender === "male" ? "m" : p.gender === "female" ? "f" : "";
function seniority(a: Person, b: Person, graph: Graph) {
  const assertion = graph.relations.find(
    (e) =>
      e.type === "sibling" &&
      e.certainty === "confirmed" &&
      ends(e).includes(a.id) &&
      ends(e).includes(b.id),
  );
  const x = bounds(a.birthDate),
    y = bounds(b.birthDate);
  const date =
    x && y ? (x[1] < y[0] ? "younger" : y[1] < x[0] ? "older" : "") : "";
  if (
    assertion?.type !== "sibling" ||
    !["a_older", "b_older"].includes(assertion.relativeOrder)
  )
    return date;
  const declared =
    (assertion.relativeOrder === "a_older") === (assertion.aId === b.id)
      ? "older"
      : "younger";
  return date && date !== declared ? "" : declared;
}
function degree(n: number) {
  if (n <= 3) return ["", "First", "Second", "Third"][n];
  const suffix =
    n % 100 >= 11 && n % 100 <= 13
      ? "th"
      : (({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ??
        "th");
  return n + suffix;
}
function paths(graph: Graph, from: string, to: string, limit: number) {
  const byId = new Map<string, Arc[]>();
  for (const e of [...graph.relations].sort((a, b) =>
    a.id.localeCompare(b.id),
  )) {
    const [x, y] = ends(e),
      lateral = e.type === "partner" ? "p" : "s";
    function push(id: string, arc: Arc) {
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id)!.push(arc);
    }
    push(x, { to: y, edge: e, dir: e.type === "parent" ? "d" : lateral });
    push(y, { to: x, edge: e, dir: e.type === "parent" ? "u" : lateral });
  }
  const queue: Path[] = [{ people: [from], steps: [] }],
    found: Path[] = [];
  const seen = new Map<string, number>();
  let work = 0,
    limited = false;
  if (from === to) return { found: queue, limited };
  for (let i = 0; i < queue.length && !limited; i++) {
    const path = queue[i]!;
    for (const arc of byId.get(path.people.at(-1)!) ?? []) {
      if (++work > limit) {
        limited = true;
        break;
      }
      if (path.people.includes(arc.to)) continue;
      const next = {
        people: [...path.people, arc.to],
        steps: [...path.steps, arc],
      };
      if (arc.to === to) {
        found.push(next);
        continue;
      }
      const dirs = next.steps.map((s) => s.dir).join("");
      const blood = next.steps.every((s) => s.edge.kind === "biological");
      const signature = [
        arc.to,
        dirs[0],
        arc.dir,
        blood,
        /^u*d*$/.test(dirs),
        path.people[1] ?? arc.to,
      ].join(":");
      const count = seen.get(signature) ?? 0;
      if (count >= 4) continue;
      seen.set(signature, count + 1);
      queue.push(next);
    }
  }
  return { found, limited };
}
function describe(graph: Graph, path: Path, people: Map<string, Person>) {
  const p = path.people.map((id) => people.get(id)!),
    a = p[0]!,
    b = p.at(-1)!,
    g = gender(b);
  const sex = (m: string, f: string, n: string) =>
    g === "m" ? m : g === "f" ? f : n;
  const order = seniority(a, b, graph);
  const up = sex("father", "mother", "parent"),
    down = sex("son", "daughter", "child");
  const route = path.steps.map((s) => s.dir).join(""),
    first = path.steps[0]?.edge;
  const line =
    gender(p[1] ?? a) === "m"
      ? "paternal"
      : gender(p[1] ?? a) === "f"
        ? "maternal"
        : "";
  let key = "chain",
    custom: Term | undefined,
    uncertain = path.steps.some(
      (s) => s.edge.certainty !== "confirmed" || s.edge.kind === "unknown",
    ),
    priority = 1;
  let degreeLabel = "",
    prefix = "",
    py = "",
    en = "";
  const sibling = () =>
    order && g
      ? order + sex("brother", "sister", "sibling")
      : sex("brother", "sister", "sibling");
  const parentPath = path.steps.every((s) => s.edge.kind === "biological");
  if (!route) key = "self";
  else if (route === "p" && first?.type === "partner") {
    key =
      first.status === "widowed"
        ? "widowed"
        : first.status === "separated"
          ? "separated"
          : ["ended", "divorced"].includes(first.status)
            ? first.kind === "marriage"
              ? "former"
              : "past"
            : first.kind === "marriage"
              ? sex("husband", "wife", "spouse")
              : "partner";
    uncertain ||= first.status === "unknown";
  } else if (
    route === "u" ||
    route === "d" ||
    route === "up" ||
    route === "pd"
  ) {
    const direct = route.length === 1,
      parent = route.startsWith("u");
    key = parent ? up : down;
    if (first?.kind === "guardian") key = parent ? "guardian" : "ward";
    if (!direct) {
      const partner = path.steps.find((s) => s.dir === "p")!.edge;
      if (
        partner.type !== "partner" ||
        partner.status !== "current" ||
        (!parentPath &&
          path.steps.some(
            (s) =>
              s.edge.type === "parent" &&
              !["biological", "adoptive"].includes(s.edge.kind),
          ))
      )
        return;
      if (
        graph.relations.some(
          (r) =>
            r.type === "parent" &&
            r.parentId === (parent ? b : a).id &&
            r.childId === (parent ? a : b).id,
        )
      )
        return;
      priority = 2;
    }
    if (!direct || first?.kind === "step") {
      prefix = "继";
      py = "jì ";
      en = "Step";
    } else if (first?.kind === "adoptive") {
      prefix = "养";
      py = "yǎng ";
      en = "Adoptive ";
    } else if (first?.kind === "unknown") {
      key = parent ? "parent" : "child";
    }
  } else if (
    route === "s" ||
    (route === "ud" &&
      (parentPath || path.steps.some((s) => s.edge.kind === "adoptive")))
  ) {
    key = sibling();
    const parents = (id: string) =>
      new Set(
        graph.relations.flatMap((e) =>
          e.type === "parent" &&
          e.childId === id &&
          e.kind === "biological" &&
          e.certainty === "confirmed"
            ? [e.parentId]
            : [],
        ),
      );
    const x = parents(a.id),
      y = parents(b.id);
    const count = [...x].filter((k) => y.has(k)).length;
    const stated = graph.relations.find(
      (e) =>
        e.type === "sibling" &&
        ends(e).includes(a.id) &&
        ends(e).includes(b.id),
    );
    const proved =
      x.size === 2 && y.size === 2 && count
        ? count === 2
          ? "full"
          : "half"
        : "unknown";
    const declared = stated?.type === "sibling" ? stated.kind : "unknown";
    degreeLabel = proved === "unknown" ? declared : proved;
    if (proved !== "unknown" && declared !== "unknown" && proved !== declared) {
      uncertain = true;
      degreeLabel = "unknown";
    }
    if (route === "ud" && !parentPath) {
      prefix = "收养关系的";
      py = "shōu yǎng guān xì de ";
      en = "Adoptive ";
      degreeLabel = "adoptive";
    }
    if (degreeLabel === "half") {
      prefix = "半血缘";
      py = "bàn xuè yuán ";
      en = "Half-";
    }
  } else if (parentPath && /^(u+|d+)$/.test(route)) {
    const parent = route.startsWith("u");
    key = "grand" + (parent ? up : down);
    const base = lexicon[key]!;
    if (route.length > 2) {
      key = "line." + route[0] + route.length;
      custom = [
        parent ? "直系祖先" : "直系后代",
        parent ? "zhí xì zǔ xiān" : "zhí xì hòu dài",
        "Great-" + "great-".repeat(route.length - 3) + base[2].toLowerCase(),
      ];
    } else if (parent && g) key = line + key;
    else if (!parent && g) {
      if (!gender(p[1]!)) key = "grandchild";
      else if (gender(p[1]!) === "f") {
        prefix = "外";
        py = "wài ";
      }
    }
  } else if ((parentPath && route === "uud") || route === "us") {
    const age = seniority(p[1]!, b, graph);
    key = g
      ? line +
        (g === "m" && line === "paternal" ? age : "") +
        sex("uncle", "aunt", "")
      : "parentsibling";
    uncertain ||= key === "paternaluncle";
  } else if ((parentPath && route === "udd") || route === "sd") {
    const via = gender(p.at(-2)!);
    key =
      via && g
        ? (via === "f" ? "sister" : "") + sex("nephew", "niece", "")
        : "nibling";
  } else if (parentPath && /^u{2,}d{2,}$/.test(route)) {
    const m = route.indexOf("d"),
      n = route.length - m,
      d = Math.min(m, n) - 1,
      r = Math.abs(m - n);
    const enTerm =
      degree(d) +
      " cousin" +
      (r === 0
        ? ""
        : r === 1
          ? " once removed"
          : r === 2
            ? " twice removed"
            : " " + r + " times removed");
    key = "cousin." + m + "." + n;
    custom = ["旁系亲属", "páng xì qīn shǔ", enTerm];
    const via = gender(p.at(-2)!);
    if (m === 2 && n === 2) {
      const clan = line === "paternal" && via === "m",
        biao = line === "maternal" || via === "f";
      const word = lexicon[sibling()]!;
      if ((clan || biao) && order && g) {
        key = (clan ? "tang" : "biao") + "." + sibling();
        custom = [
          (clan ? "堂" : "表") + word[0][0],
          (clan ? "táng " : "biǎo ") + word[1].split(" ")[0],
          enTerm,
        ];
      } else {
        key = "cousin";
        custom = undefined;
        uncertain = true;
      }
    } else if (
      m === 3 &&
      n === 2 &&
      line === "paternal" &&
      g === "f" &&
      (gender(p[2]!) === "f" || via === "f")
    ) {
      key = "biaogu";
      custom = undefined;
    } else if (
      m === 2 &&
      n === 3 &&
      via === "m" &&
      g === "f" &&
      (gender(p[1]!) === "f" || gender(p.at(-3)!) === "f")
    ) {
      key = "biaozhinv";
      custom = undefined;
    }
  } else {
    priority = 4;
    uncertain = true;
  }
  const short: Record<string, Term> = {
    father: ["父", "fù", "Father"],
    mother: ["母", "mǔ", "Mother"],
    son: ["子", "zǐ", "Son"],
    daughter: ["女", "nǚ", "Daughter"],
  };
  const term =
    custom ??
    (prefix === "养" || prefix === "继" ? short[key] : undefined) ??
    lexicon[key]!;
  const standard = prefix + term[0],
    english = en ? en + term[2].toLowerCase() : term[2];
  const relationKey = (en ? en.trim().toLowerCase() + "." : "") + key;
  const address =
    key === "chain"
      ? undefined
      : (graph.overrides.find((o) => o.from === a.id && o.to === b.id) ??
        graph.overrides.find((o) => o.relationKey === relationKey));
  return {
    relationKey,
    standard,
    pinyin: py + term[1],
    english,
    everyday: prefix ? standard : (term[3] ?? standard),
    everydayEn: prefix ? english : (term[4] ?? english),
    address,
    degreeLabel,
    certainty: uncertain ? "ambiguous" : "confirmed",
    path,
    priority: route.length <= 1 ? 0 : priority,
  };
}
export function resolvePair(
  graph: Graph,
  a: string,
  b: string,
  budget = 50000,
) {
  const people = new Map(graph.people.map((p) => [p.id, p]));
  function direction(from: string, to: string) {
    if (!people.has(from) || !people.has(to))
      return { candidates: [], certainty: "insufficient", complete: false };
    const { found, limited } = paths(graph, from, to, budget);
    const candidates = found
      .map((path) => describe(graph, path, people))
      .filter((r) => !!r)
      .sort(
        (a, b) =>
          a.priority - b.priority ||
          a.path.steps.length - b.path.steps.length ||
          a.relationKey.localeCompare(b.relationKey),
      );
    const unique = [
      ...new Map(
        candidates
          .filter((r) => r.priority < 4 || r === candidates[0])
          .reverse()
          .map((r) => [r.relationKey, r]),
      ).values(),
    ].reverse();
    const complete = !limited && unique.length <= 8;
    return {
      candidates: unique.slice(0, 8),
      complete,
      certainty: complete
        ? (unique[0]?.certainty ?? "unrelated_in_visible_graph")
        : "budget_exceeded",
    };
  }
  return { forward: direction(a, b), reverse: direction(b, a), ruleVersion };
}
