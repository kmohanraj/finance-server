import Joi from "joi";

export const userParamsValidator = (params: unknown): Joi.ValidationResult => {
  return Joi.object()
    .keys({})
    .prefs({ errors: { label: "key" } })
    .validate(params);
};
