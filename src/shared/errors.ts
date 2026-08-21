export class UserInputError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'UserInputError';
  }
}

export class NotFoundError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class ConfigurationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ConfigurationError';
  }
}
