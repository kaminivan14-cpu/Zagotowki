export const canDeleteOrders = (employee, capabilities) =>
  ["owner", "administrator", "manager"].includes(employee.role) &&
  capabilities.includes("orders.delete");
export const deleteLabels = {
  pl: {
    single: "Usuń zamówienie",
    bulk: "Usuń wszystkie zamówienia",
    confirm: "Czy na pewno chcesz usunąć to zamówienie?",
    warning: "Ta operacja usunie zamówienie z widoku Kitchen.",
    bulkWarning:
      "Zamówienia z tego zakresu znikną z Kitchen. Historia pozostanie zachowana. Nowe zamówienia, które pojawią się po otwarciu tego okna, nie zostaną usunięte.",
    location: "Lokalizacja",
    items: "Liczba pozycji",
    scope: "Zakres",
    count: "Liczba zamówień",
    type: "Wpisz USUŃ lub DELETE, aby potwierdzić",
    cancel: "Anuluj",
    confirmButton: "Potwierdź usunięcie",
    success: (n) => `Usunięto zamówienia: ${n}.`,
    inFlight:
      "Callback tego zamówienia jest w trakcie wysyłki. Poczekaj na zakończenie i ponów.",
    error:
      "Nie udało się usunąć zamówień. Sprawdź uprawnienia i połączenie; ponów tę samą operację.",
  },
  uk: {
    single: "Видалити замовлення",
    bulk: "Видалити всі замовлення",
    confirm: "Ви впевнені, що хочете видалити це замовлення?",
    warning: "Ця операція прибере замовлення з Kitchen.",
    bulkWarning:
      "Замовлення в цьому діапазоні зникнуть із Kitchen. Історія збережеться. Нові замовлення, що з’являться після відкриття цього вікна, не буде видалено.",
    location: "Локація",
    items: "Кількість позицій",
    scope: "Діапазон",
    count: "Кількість замовлень",
    type: "Введіть USUŃ або DELETE для підтвердження",
    cancel: "Скасувати",
    confirmButton: "Підтвердити видалення",
    success: (n) => `Видалено замовлень: ${n}.`,
    inFlight:
      "Callback цього замовлення зараз надсилається. Дочекайтеся завершення та повторіть.",
    error:
      "Не вдалося видалити замовлення. Перевірте права доступу та з’єднання; повторіть ту саму операцію.",
  },
};
