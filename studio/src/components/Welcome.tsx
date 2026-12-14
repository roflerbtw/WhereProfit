import { Icon } from "./Common.tsx";
export function Welcome({
  onStart,
  onDemo,
}: {
  onStart: () => void;
  onDemo: () => void;
}) {
  return (
    <section className="welcome-content">
      <div className="welcome-actions">
        <p>Введите данные своего бизнеса или попробуйте готовый демонстрационный пример.</p>
        <button className="primary-button" onClick={onStart}>
          Начать с моих цифр
          <Icon name="arrow" />
        </button>
        <button className="secondary-button" onClick={onDemo}>
          Попробовать на примере
        </button>
        <p>
          Без регистрации и передачи финансовых данных. Сессия автоматически
          сохраняется в этом браузере.
        </p>
      </div>
      <div className="welcome-river" aria-hidden="true">
        <svg viewBox="0 0 1000 420" preserveAspectRatio="none">
          <defs>
            <linearGradient id="welcome-stream">
              <stop stopColor="#9298D7" />
              <stop offset=".5" stopColor="#79B7C7" />
              <stop offset="1" stopColor="#8EDACA" />
            </linearGradient>
          </defs>
          <path className="welcome-plane" d="M80 260 590 40 950 210 440 410Z" />
          <path
            className="welcome-wide"
            d="M0 180C360 180 560 60 1000 60V170C600 170 360 260 0 260Z"
          />
          <path
            className="welcome-thin"
            d="M0 250C450 250 550 350 1000 350V365C550 365 450 270 0 270Z"
          />
        </svg>
        <span>Цифры → гипотеза → проверка</span>
      </div>
      <ol className="welcome-steps">
        <li>
          <span>01</span>
          <h2>Увидеть картину</h2>
          <p>Выручка, расходы, налоги и то, что остаётся в бизнесе.</p>
        </li>
        <li>
          <span>02</span>
          <h2>Выбрать рычаг</h2>
          <p>Сравнить средний чек, загрузку и себестоимость.</p>
        </li>
        <li>
          <span>03</span>
          <h2>Проверить на деле</h2>
          <p>Зафиксировать план, бюджет и сравнить прогноз с фактом.</p>
        </li>
      </ol>
    </section>
  );
}
