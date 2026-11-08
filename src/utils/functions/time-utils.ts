export class TimeHelpers {
  private static readonly SECOND = 1000;
  private static readonly MINUTE = 60 * TimeHelpers.SECOND;
  private static readonly HOUR = 60 * TimeHelpers.MINUTE;
  private static readonly DAY = 24 * TimeHelpers.HOUR;
  private static readonly WEEK = 7 * TimeHelpers.DAY;
  private static readonly MONTH = 30 * TimeHelpers.DAY;
  private static readonly YEAR = 365 * TimeHelpers.DAY;

  static secondsToMs(value: number) {
    return value * TimeHelpers.SECOND;
  }
  static minuteToMs(value: number) {
    return value * TimeHelpers.MINUTE;
  }
  static hoursToMs(value: number) {
    return value * TimeHelpers.HOUR;
  }
  static daysToMs(value: number) {
    return value * TimeHelpers.DAY;
  }
  static weeksToMs(value: number) {
    return value * TimeHelpers.WEEK;
  }
  static monthsToMs(value: number) {
    return value * TimeHelpers.MONTH;
  }
  static yearsToMs(value: number) {
    return value * TimeHelpers.YEAR;
  }
}
