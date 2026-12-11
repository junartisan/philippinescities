from __future__ import annotations

from typing import Any


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _validate_value(value: Any, spec: dict[str, Any], path: str, errors: list[str]) -> None:
    expected = spec.get("type")
    if expected == "object":
        if not isinstance(value, dict):
            errors.append(f"{path} must be an object")
            return
        properties = spec.get("properties") or {}
        if properties:
            unknown = sorted(set(value) - set(properties))
            for key in unknown:
                errors.append(f"{path}.{key} is not a recognized attribute")
        for required in spec.get("required") or []:
            if required not in value or value[required] in (None, ""):
                errors.append(f"{path}.{required} is required")
        for key, child_spec in properties.items():
            if key in value and value[key] is not None:
                _validate_value(value[key], child_spec, f"{path}.{key}", errors)
        return

    if expected == "array":
        if not isinstance(value, list):
            errors.append(f"{path} must be a list")
            return
        min_items = spec.get("minItems")
        max_items = spec.get("maxItems")
        if isinstance(min_items, int) and len(value) < min_items:
            errors.append(f"{path} must contain at least {min_items} item(s)")
        if isinstance(max_items, int) and len(value) > max_items:
            errors.append(f"{path} must contain at most {max_items} item(s)")
        if spec.get("uniqueItems"):
            rendered = [repr(item) for item in value]
            if len(rendered) != len(set(rendered)):
                errors.append(f"{path} must not contain duplicate values")
        item_spec = spec.get("items") or {}
        for index, item in enumerate(value):
            _validate_value(item, item_spec, f"{path}[{index}]", errors)
        return

    enum_values = spec.get("enum")
    if enum_values is not None and value not in enum_values:
        errors.append(f"{path} must be one of: {', '.join(map(str, enum_values))}")
        return

    if expected == "string":
        if not isinstance(value, str):
            errors.append(f"{path} must be text")
            return
        min_length = spec.get("minLength")
        max_length = spec.get("maxLength")
        if isinstance(min_length, int) and len(value) < min_length:
            errors.append(f"{path} must be at least {min_length} characters")
        if isinstance(max_length, int) and len(value) > max_length:
            errors.append(f"{path} must be at most {max_length} characters")
        return

    if expected == "number":
        if not _is_number(value):
            errors.append(f"{path} must be a number")
            return
        minimum = spec.get("minimum")
        maximum = spec.get("maximum")
        if _is_number(minimum) and value < minimum:
            errors.append(f"{path} must be at least {minimum}")
        if _is_number(maximum) and value > maximum:
            errors.append(f"{path} must be at most {maximum}")
        return

    if expected == "integer":
        if isinstance(value, bool) or not isinstance(value, int):
            errors.append(f"{path} must be a whole number")
            return
        minimum = spec.get("minimum")
        maximum = spec.get("maximum")
        if isinstance(minimum, int) and value < minimum:
            errors.append(f"{path} must be at least {minimum}")
        if isinstance(maximum, int) and value > maximum:
            errors.append(f"{path} must be at most {maximum}")
        return

    if expected == "boolean" and not isinstance(value, bool):
        errors.append(f"{path} must be true or false")


def validate_service_attributes(schema: dict[str, Any] | None, attributes: dict[str, Any]) -> list[str]:
    if not schema:
        return []
    errors: list[str] = []
    _validate_value(attributes or {}, schema, "dynamic_attributes", errors)
    return errors
