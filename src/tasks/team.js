// РБ-079 «Команда»: the columns of the table (all sortable) and the sort (stable: name, then id).
export const TEAM_COLUMNS = [
  ["name", "Ім’я"],
  ["department", "Відділ"],
  ["active", "Активні завдання", "end"],
  ["overdue", "Прострочені", "end"],
  ["completed", "Виконано", "end"],
  ["percent", "% виконання", "end"],
  ["estimated_minutes", "Орієнтовний час", "end"],
  ["actual_minutes", "Фактичний час", "end"],
];
const value = (e, key) => (key === "name" ? String(e.name || "").toLowerCase() : key === "department" ? String(e.department?.name || "").toLowerCase() : e[key]);
export function sortTeam(rows, key = "name", dir = "asc") {
  const sign = dir === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = value(a, key),
      y = value(b, key);
    if (x !== y) {
      // empty values (no department, no % yet) always last
      if (x == null || x === "") return 1;
      if (y == null || y === "") return -1;
      return (x < y ? -1 : 1) * sign;
    }
    return String(a.name).localeCompare(String(b.name)) || a.id - b.id;
  });
}
