import pytest

from app.main import app

# A pairing challenge lives in memory, an iNaturalist taxon id is only logged, and a garden year is a calendar year.
NOT_ROW_IDS = {"challenge", "inat_id", "year"}
LARGEST = 2**31 - 1
OUT_OF_RANGE = [0, -1, LARGEST + 1]


def is_row_id(where: str, name: str, schema: dict) -> bool:
    integer = any(
        option.get("type") == "integer" or option.get("items", {}).get("type") == "integer"
        for option in schema.get("anyOf", [schema])
    )
    return integer and name not in NOT_ROW_IDS and (where == "path" or name.endswith(("_id", "_ids")))


def id_inputs() -> list[tuple[str, str, str, str]]:
    """Every row id a route reads from its path, query or JSON body, as (method, path, where, name). Read from the
    schema FastAPI builds off its route table, so a new route is covered as soon as it is added. Every integer path
    parameter counts, whatever its name, unless it is listed in NOT_ROW_IDS."""
    schema = app.openapi()
    found = []
    for path, operations in schema["paths"].items():
        for method, operation in operations.items():
            for param in operation.get("parameters", []):
                if is_row_id(param["in"], param["name"], param["schema"]):
                    found.append((method.upper(), path, param["in"], param["name"]))
            body = operation.get("requestBody", {}).get("content", {}).get("application/json", {}).get("schema", {})
            if "$ref" in body:
                fields = schema["components"]["schemas"][body["$ref"].rsplit("/", 1)[1]]["properties"]
                found += [
                    (method.upper(), path, "body", name)
                    for name, field in fields.items()
                    if is_row_id("body", name, field)
                ]
    return found


ID_INPUTS = id_inputs()


def path_names(path: str) -> list[str]:
    return [part[1:-1] for part in path.split("/") if part.startswith("{")]


def request_for(method: str, path: str, where: str, name: str, value: int) -> dict:
    url = path.format_map({part: value if (where, part) == ("path", name) else 1 for part in path_names(path)})
    if where == "query":
        return {"method": method, "url": url, "params": {name: value}}
    if where == "body":
        return {"method": method, "url": url, "json": {name: [value] if name.endswith("_ids") else value}}
    return {"method": method, "url": url}


def rejects(response, where: str, name: str) -> bool:
    return response.status_code == 422 and any(
        error["loc"][:2] == [where, name] for error in response.json()["detail"]
    )


@pytest.mark.parametrize("value", OUT_OF_RANGE)
@pytest.mark.parametrize(("method", "path", "where", "name"), ID_INPUTS)
async def test_an_id_outside_the_database_range_is_refused(failing_client, garden, method, path, where, name, value):
    response = await failing_client.request(**request_for(method, path, where, name, value))

    assert rejects(response, where, name), (response.status_code, response.text)


@pytest.mark.parametrize(("method", "path", "where", "name"), [i for i in ID_INPUTS if i[2] == "path"])
async def test_the_largest_id_reaches_the_route(failing_client, garden, method, path, where, name):
    response = await failing_client.request(**request_for(method, path, where, name, LARGEST))

    assert response.status_code != 500
    assert not rejects(response, where, name)
