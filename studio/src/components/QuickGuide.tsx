export const GUIDE_KEY = "whereprofit:guide:v1";

export function needsGuide(): boolean {
  try {
    return localStorage.getItem(GUIDE_KEY) !== "seen";
  } catch {
    return true;
  }
}

export function QuickGuide({ onClose }: { onClose: () => void }) {
  return (
    <aside className="quick-guide" aria-labelledby="guide-title">
      <div className="guide-intro">
        <span className="section-label">Первое знакомство · 30 секунд</span>
        <h2 id="guide-title">От ваших цифр — к проверке решения</h2>
        <p>
          Начните со своих показателей или откройте демо с вымышленными цифрами.
          Все шаги можно пройти без регистрации.
        </p>
      </div>
      <ol>
        <li>
          <strong>1. Цифры</strong>
          <span>Заказы, средний чек, расходы и налоги за один период.</span>
        </li>
        <li>
          <strong>2. Диагностика</strong>
          <span>Посмотрите, сколько остаётся и куда уходят деньги.</span>
        </li>
        <li>
          <strong>3. Гипотезы</strong>
          <span>Сравните три изменения и выберите одно для проверки.</span>
        </li>
        <li>
          <strong>4. Проверка и факт</strong>
          <span>Зафиксируйте план. После эксперимента внесите результат.</span>
        </li>
      </ol>
      <p className="guide-privacy">
        Анимации можно поставить на паузу — расчёты продолжаются. Данные и сброс
        доступны в разделе «Данные и экспорт».
      </p>
      <button className="secondary-button" onClick={onClose}>
        Понятно, продолжить
      </button>
    </aside>
  );
}
