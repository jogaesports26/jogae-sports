import { formatDuration, WEEKDAY_SHORT } from '../../agenda/weekGrid'

interface Props {
  days: Date[]
  selectedDayIndex: number
  onSelectDay: (index: number) => void
  durationOptions: number[]
  duration: number
  onSelectDuration: (minutes: number) => void
}

export default function DayAndDurationPicker({
  days,
  selectedDayIndex,
  onSelectDay,
  durationOptions,
  duration,
  onSelectDuration,
}: Props) {
  return (
    <>
      <section className="booking-section">
        <h2 className="booking-section__title">Escolha o dia</h2>
        <div className="day-pills">
          {days.map((day, index) => {
            const dayOfWeek = day.getDay()
            const active = index === selectedDayIndex
            return (
              <button
                key={day.toISOString()}
                type="button"
                className={`day-pill${active ? ' day-pill--active' : ''}`}
                onClick={() => onSelectDay(index)}
                aria-pressed={active}
              >
                <span className="day-pill__weekday">{WEEKDAY_SHORT[dayOfWeek]}</span>
                <span className="day-pill__number">{day.getDate()}</span>
              </button>
            )
          })}
        </div>
      </section>

      {durationOptions.length > 1 && (
        <section className="booking-section">
          <h2 className="booking-section__title">Quanto tempo você quer jogar?</h2>
          <div className="duration-pills">
            {durationOptions.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className={`duration-pill${duration === minutes ? ' duration-pill--active' : ''}`}
                onClick={() => onSelectDuration(minutes)}
                aria-pressed={duration === minutes}
              >
                {formatDuration(minutes)}
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
