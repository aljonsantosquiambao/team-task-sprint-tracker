


def register_and_login(client, email, full_name):
    client.post(
        "/api/v1/auth/register",
        json={
            "full_name": full_name,
            "email": email,
            "password": "TestPassword123!",
        },
    )

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": email,
            "password": "TestPassword123!",
        },
    )

    assert response.status_code == 200

    return response.json()["access_token"]


def test_create_task_successfully(client):
    token = register_and_login(
        client,
        "taskcreator@example.com",
        "Task Creator",
    )

    response = client.post(
        "/api/v1/tasks/",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "Create automated tests",
            "description": "Test task creation.",
            "status": "TODO",
            "priority": "HIGH",
        },
    )

    assert response.status_code == 201

    data = response.json()["data"]

    assert data["title"] == "Create automated tests"
    assert data["status"] == "TODO"
    assert data["priority"] == "HIGH"


def test_list_tasks_only_shows_member_tasks(client):
    token = register_and_login(
        client,
        "tasklist@example.com",
        "Task List User",
    )

    client.post(
        "/api/v1/tasks/",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "My private task",
            "status": "TODO",
            "priority": "MEDIUM",
        },
    )

    response = client.get(
        "/api/v1/tasks/",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200

    data = response.json()

    assert data["meta"]["total"] == 1
    assert data["data"][0]["title"] == "My private task"



def test_member_can_delete_own_task(client):
    token = register_and_login(
        client,
        "taskowner@example.com",
        "Task Owner",
    )

    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post(
        "/api/v1/tasks/",
        headers=headers,
        json={
            "title": "Task for owner deletion test",
            "descriptions": [
                "First accomplishment",
                "Second accomplishment",
            ],
            "status": "COMPLETED",
            "priority": "LOW",
        },
    )

    assert create_response.status_code == 201

    task_id = create_response.json()["data"]["id"]

    delete_response = client.delete(
        f"/api/v1/tasks/{task_id}",
        headers=headers,
    )

    assert delete_response.status_code == 200

    get_response = client.get(
        f"/api/v1/tasks/{task_id}",
        headers=headers,
    )

    assert get_response.status_code == 404


def test_member_cannot_delete_another_users_task(client):
    owner_token = register_and_login(
        client,
        "originalowner@example.com",
        "Original Owner",
    )

    other_token = register_and_login(
        client,
        "othermember@example.com",
        "Other Member",
    )

    owner_headers = {
        "Authorization": f"Bearer {owner_token}"
    }

    other_headers = {
        "Authorization": f"Bearer {other_token}"
    }

    create_response = client.post(
        "/api/v1/tasks/",
        headers=owner_headers,
        json={
            "title": "Protected task",
            "descriptions": ["Protected accomplishment"],
            "status": "TODO",
            "priority": "MEDIUM",
        },
    )

    assert create_response.status_code == 201

    task_id = create_response.json()["data"]["id"]

    delete_response = client.delete(
        f"/api/v1/tasks/{task_id}",
        headers=other_headers,
    )

    assert delete_response.status_code == 403

    get_response = client.get(
        f"/api/v1/tasks/{task_id}",
        headers=owner_headers,
    )

    assert get_response.status_code == 200

def test_task_filter_by_priority(client):
    token = register_and_login(
        client,
        "taskfilter@example.com",
        "Task Filter User",
    )

    headers = {"Authorization": f"Bearer {token}"}

    client.post(
        "/api/v1/tasks/",
        headers=headers,
        json={
            "title": "High priority task",
            "status": "TODO",
            "priority": "HIGH",
        },
    )

    client.post(
        "/api/v1/tasks/",
        headers=headers,
        json={
            "title": "Low priority task",
            "status": "TODO",
            "priority": "LOW",
        },
    )

    response = client.get(
        "/api/v1/tasks/?priority=HIGH",
        headers=headers,
    )

    assert response.status_code == 200

    data = response.json()

    assert data["meta"]["total"] == 1
    assert data["data"][0]["priority"] == "HIGH"
