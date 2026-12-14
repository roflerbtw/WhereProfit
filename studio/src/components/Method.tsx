import type { RefObject } from "react";
export function Method({
  dialogRef,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
}) {
  return (
    <dialog
      className="method-dialog"
      ref={dialogRef}
      aria-labelledby="method-title"
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.currentTarget.close();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const buttons =
          event.currentTarget.querySelectorAll<HTMLButtonElement>("button");
        const first = buttons[0],
          last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
    >
      <div className="method-inner">
        <button className="dialog-close" aria-label="Закрыть окно «Как считаем»" onClick={() => dialogRef.current?.close()}>×</button>
        <span className="section-label">Прозрачная модель</span>
        <h2 id="method-title" tabIndex={-1}>
          Как деньги становятся
          <br />
          результатом
        </h2>
        <p>
          Прибыль — это выручка за вычетом всех указанных переменных, постоянных
          и дополнительных расходов, комиссий, бюджета эксперимента и налогов.
        </p>
        <div className="formula">Выручка − расходы − налоги = прибыль</div>
        <h3>Одинаковый масштаб для всех лент</h3>
        <p>
          Толщина каждой ленты равна её доле от общей суммы. Нулевая сумма не
          рисует поток. При убытке отдельный красный источник показывает
          дефицит: он не является выручкой.
        </p>
        <h3>Сценарий — условие, а не обещание</h3>
        <p>
          Каждый сценарий сравнивается с одной исходной базой. Эффекты не
          складываются автоматически. Изменение спроса и качества нужно
          проверить отдельно.
        </p>
        <h3>Окупаемость изменения</h3>
        <p>
          Порог эксперимента — минимальное число дополнительных заказов либо
          прибавка к чеку или экономия на заказе, при которых прибыль с учётом
          бюджета не ниже исходной. Комиссии и налог округляются каждый отдельно
          до сотой доли выбранной валюты. При ограничении мощности порог может не достигаться.
        </p>
        <h3>Как сравниваем факт</h3>
        <p>
          Вносятся полные показатели за период той же длительности. Факт
          сравнивается с зафиксированным прогнозом и с исходной базой.
          Отклонение в процентах показывается только при положительной базе
          сравнения. Совпадение или рост не доказывают причинную связь с
          экспериментом.
        </p>
        <p>
          Все суммы вводятся в одной выбранной валюте; конвертации нет. Налоговые ставки задаёт пользователь. Без НДС, льгот, вычетов и
          годовых ограничений. Числа округляются до сотой доли выбранной валюты; исходные данные не
          отправляются на сервер.
        </p>
        <form method="dialog">
          <button className="primary-button">Понятно</button>
        </form>
      </div>
    </dialog>
  );
}
