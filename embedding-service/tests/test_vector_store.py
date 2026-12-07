from conftest import make_job

import vector_store


def test_tag_key_slugifies_and_rejects_empty():
    assert vector_store.tag_key("Full Stack") == "tag_full_stack"
    assert vector_store.tag_key("  C++ ") == "tag_c"
    assert vector_store.tag_key("!!!") == ""


def test_build_document_puts_title_and_skills_first_and_truncates():
    job = make_job("1", "Data Engineer", "x" * 5000, ["Python", "SQL"])
    doc = vector_store.build_document(job)
    assert doc.startswith("Data Engineer. Skills: Python, SQL. ")
    assert len(doc) == vector_store.MAX_DOC_CHARS


def test_build_metadata_is_flat_and_filterable():
    meta = vector_store.build_metadata(make_job("1", "Dev", "", [" Python ", "", "Full Stack"], location=" Remote "))
    assert meta["location"] == "remote"
    assert meta["tags_display"] == "Python, Full Stack"
    assert meta["tag_python"] is True and meta["tag_full_stack"] is True
    assert all(isinstance(v, (str, int, float, bool)) for v in meta.values())


def test_upsert_is_idempotent(collection):
    job = make_job("same-id", "Python Dev", "python")
    assert vector_store.upsert_jobs([job]) == 1
    vector_store.upsert_jobs([{**job, "title": "Renamed"}])
    assert collection.count() == 1
    assert collection.get(ids=["same-id"])["metadatas"][0]["title"] == "Renamed"


def test_upsert_empty_list_is_a_noop(collection):
    assert vector_store.upsert_jobs([]) == 0
    assert collection.count() == 0
