from uuid import uuid4


def register_member(client):
    email = f"assignment-{uuid4().hex}@example.com"
    password = "TestPassword123!"

    response = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Assignment Test Member",
            "email": email,
            "password": password,
        },
    )

    assert response.status_code == 201

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": email,
            "password": password,
        },
    )

    assert response.status_code == 200

    data = response.json()

    return {
        "id": data["user"]["id"],
        "headers": {
            "Authorization": f"Bearer {data['access_token']}",
        },
    }


def create_test_task(client, member, assignee_id=None):
    response = client.post(
        "/api/v1/tasks/",
        headers=member["headers"],
        json={
            "title": "Assignment Test Task",
            "descriptions": [
                "First accomplishment",
                "Second accomplishment",
            ],
            "status": "TODO",
            "priority": "MEDIUM",
            "assignee_id": assignee_id,
        },
    )

    assert response.status_code == 201

    return response.json()["data"]


def test_member_can_create_self_assigned_task(client):
    member = register_member(client)

    task = create_test_task(
        client,
        member,
        member["id"],
    )

    assert task["assignee_id"] == member["id"]
    assert task["created_by"] == member["id"]
    assert len(task["descriptions"]) == 2


def test_member_can_create_unassigned_task(client):
    member = register_member(client)

    task = create_test_task(client, member)

    assert task["assignee_id"] is None


def test_member_cannot_create_task_assigned_to_other_user(client):
    member = register_member(client)
    other_member = register_member(client)

    response = client.post(
        "/api/v1/tasks/",
        headers=member["headers"],
        json={
            "title": "Unauthorized Assignment",
            "assignee_id": other_member["id"],
        },
    )

    assert response.status_code == 403


def test_member_can_assign_own_unassigned_task(client):
    member = register_member(client)

    task = create_test_task(client, member)

    response = client.put(
        f"/api/v1/tasks/{task['id']}",
        headers=member["headers"],
        json={
            "assignee_id": member["id"],
        },
    )

    assert response.status_code == 200

    data = response.json()["data"]

    assert data["assignee_id"] == member["id"]
    assert data["descriptions"] == task["descriptions"]
    assert data["status"] == task["status"]


def test_member_can_unassign_own_task(client):
    member = register_member(client)

    task = create_test_task(
        client,
        member,
        member["id"],
    )

    response = client.put(
        f"/api/v1/tasks/{task['id']}",
        headers=member["headers"],
        json={
            "assignee_id": None,
        },
    )

    assert response.status_code == 200
    assert response.json()["data"]["assignee_id"] is None


def test_member_cannot_reassign_task_to_other_user(client):
    member = register_member(client)
    other_member = register_member(client)

    task = create_test_task(
        client,
        member,
        member["id"],
    )

    response = client.put(
        f"/api/v1/tasks/{task['id']}",
        headers=member["headers"],
        json={
            "assignee_id": other_member["id"],
        },
    )

    assert response.status_code == 403


def test_member_cannot_claim_another_members_task(client):
    member = register_member(client)
    other_member = register_member(client)

    task = create_test_task(
        client,
        other_member,
        other_member["id"],
    )

    response = client.put(
        f"/api/v1/tasks/{task['id']}",
        headers=member["headers"],
        json={
            "assignee_id": member["id"],
        },
    )

    assert response.status_code == 403


def test_member_can_update_status_without_changing_assignee(client):
    member = register_member(client)

    task = create_test_task(
        client,
        member,
        member["id"],
    )

    response = client.put(
        f"/api/v1/tasks/{task['id']}",
        headers=member["headers"],
        json={
            "status": "COMPLETED",
        },
    )

    assert response.status_code == 200

    data = response.json()["data"]

    assert data["status"] == "COMPLETED"
    assert data["assignee_id"] == member["id"]
    assert data["completed_at"] is not None
    assert data["descriptions"] == task["descriptions"]